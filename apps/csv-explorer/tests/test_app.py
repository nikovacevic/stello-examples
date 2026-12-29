import asyncio
import time

from textual.widgets import DataTable, Input, Static

from main import CHUNK, SAMPLE, CsvExplorer


#: Would run for minutes.
SLOW = "SELECT sum(a.range * b.range) FROM range(10000000) a, range(1000000) b"


def drive(steps, path=SAMPLE):
    """Open the app without a screen, and run `steps` on it."""

    async def run():
        app = CsvExplorer(path)
        async with app.run_test(size=(120, 40)) as pilot:
            await settle(app, pilot)
            await steps(app, pilot)
        app.file.close()

    asyncio.run(run())


async def settle(app, pilot):
    await pilot.pause()
    await app.workers.wait_for_complete()
    await pilot.pause()


def status(app) -> str:
    return str(app.query_one("#status", Static).render())


def test_opens_the_sample():
    async def steps(app, pilot):
        assert status(app) == "1,200 rows"
        assert app.query_one(DataTable).row_count == CHUNK

    drive(steps)


def test_filter_updates_while_typing():
    async def steps(app, pilot):
        await pilot.press("slash", *"airport")
        await settle(app, pilot)
        assert "matching “airport”" in status(app)
        assert {row[2] for row in app.result.rows} == {"Airport"}

    drive(steps)


def test_sort_cycles_and_keeps_the_cursor_column():
    async def steps(app, pilot):
        await pilot.press("right", "o")
        await settle(app, pilot)
        assert (app.view.sort, app.view.descending) == (1, False)
        assert app.query_one(DataTable).cursor_column == 1
        await pilot.press("o")
        await settle(app, pilot)
        assert app.view.descending
        await pilot.press("o")
        await settle(app, pilot)
        assert app.view.sort is None

    drive(steps)


def test_sql_clears_the_filter_and_errors_keep_the_results():
    async def steps(app, pilot):
        await pilot.press("slash", *"latte")
        await settle(app, pilot)
        sql = app.query_one("#sql", Input)
        sql.value = "SELECT store, count(*) FROM data GROUP BY store"
        await pilot.press("escape", "s", "enter")
        await settle(app, pilot)
        assert status(app) == "4 rows"
        assert app.query_one("#filter", Input).value == ""

        sql.value = "SELECT nope FROM data"
        await pilot.press("s", "enter")
        await settle(app, pilot)
        assert app.query_one("#status").has_class("error")
        assert app.query_one(DataTable).row_count == 4

        await pilot.press("r")
        await settle(app, pilot)
        assert status(app) == "1,200 rows"

    drive(steps)


def test_a_new_query_replaces_a_slow_one():
    async def steps(app, pilot):
        app.query_one("#sql", Input).value = SLOW
        await pilot.press("s", "enter")
        await pilot.pause(0.3)
        assert status(app) == "Running…"
        await pilot.press("r")
        async with asyncio.timeout(5):
            await settle(app, pilot)
        assert status(app) == "1,200 rows"

    drive(steps)


def test_quits_during_a_slow_query():
    async def steps(app, pilot):
        app.query_one("#sql", Input).value = SLOW
        await pilot.press("s", "enter")
        await pilot.pause(0.3)
        await pilot.press("q")

    start = time.monotonic()
    drive(steps)
    assert time.monotonic() - start < 5


def test_scrolling_adds_rows():
    async def steps(app, pilot):
        await pilot.press("ctrl+end")
        await settle(app, pilot)
        await pilot.pause(0.5)
        assert app.query_one(DataTable).row_count > CHUNK

    drive(steps)


def test_markup_and_line_breaks_in_values_are_shown_plainly(tmp_path):
    path = tmp_path / "[red].csv"
    path.write_text('"[b]x",y\n"[/oops]","two\nlines"\n')

    async def steps(app, pilot):
        cells = app.query_one(DataTable).get_row_at(0)
        assert [cell.plain for cell in cells] == ["[/oops]", "two lines"]

    drive(steps, path)


def test_unreadable_file_exits_with_a_message(tmp_path):
    path = tmp_path / "bad.csv"
    path.write_bytes(b"PAR1 but not really")

    async def run():
        app = CsvExplorer(path)
        async with app.run_test() as pilot:
            await settle(app, pilot)
        app.file.close()
        assert app.return_code == 1

    asyncio.run(run())
