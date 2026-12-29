"""CSV explorer: browse, filter, and query a CSV or Parquet file in the terminal.

    python main.py --file sales.csv

The file is a table called `data` in SQL. It's only ever read, never changed.
"""

from __future__ import annotations

import argparse
import os
from dataclasses import replace
from pathlib import Path

from rich.text import Text
from textual import on, work
from textual.app import App, ComposeResult
from textual.binding import Binding
from textual.containers import Horizontal, Vertical
from textual.widgets import DataTable, Footer, Input, Static
from textual.worker import get_current_worker

from data import DEFAULT_SQL, MAX_ROWS, DataFile, QueryError, Result, View

SAMPLE = Path(__file__).parent / "sample-orders.csv"

#: Rows are added to the table this many at a time, as the user scrolls.
CHUNK = 200
MAX_CELL_WIDTH = 60


class CsvExplorer(App[None]):
    TITLE = "csv-explorer"

    CSS = """
    #title { padding: 0 1; background: $primary; color: $text; text-style: bold; }
    #columns { width: 32; height: 1fr; padding: 0 1; border: round $panel; overflow-y: auto; }
    #columns, #sql, #filter { border-title-color: $text-muted; }
    #columns.hidden { display: none; }
    #sql, #filter { border: round $panel; height: 3; }
    #sql:focus, #filter:focus, #table:focus { border: round $accent; }
    #table { height: 1fr; border: round $panel; }
    #status { padding: 0 1; height: auto; max-height: 4; color: $text-muted; }
    #status.error { color: $text-error; }
    """

    BINDINGS = [
        Binding("slash", "focus('filter')", "Filter", key_display="/"),
        Binding("s", "focus('sql')", "SQL"),
        Binding("o", "sort", "Sort column"),
        Binding("c", "toggle_columns", "Columns"),
        Binding("r", "reset", "Reset"),
        Binding("escape", "focus('table')", "Back to table", show=False),
        Binding("q", "quit", "Quit"),
    ]

    def __init__(self, path: Path) -> None:
        super().__init__()
        self.file = DataFile(path)
        self.loaded = False
        self.view = View()
        self.result: Result | None = None

    def compose(self) -> ComposeResult:
        yield Static(self.file.path.name, id="title", markup=False)
        with Horizontal():
            yield Static(id="columns")
            with Vertical():
                yield Input(DEFAULT_SQL, id="sql", select_on_focus=False)
                yield Input(placeholder="Text to find in any column", id="filter")
                yield DataTable(id="table", zebra_stripes=True)
        yield Static("Opening…", id="status", markup=False)
        yield Footer()

    def on_mount(self) -> None:
        self.query_one("#columns").border_title = "Columns"
        self.query_one("#sql").border_title = "SQL (Enter to run)"
        self.query_one("#filter").border_title = "Filter"
        self.table.focus()
        self.watch(self.table, "scroll_y", self._add_rows_if_near_end, init=False)
        self._open()

    @property
    def table(self) -> DataTable:
        return self.query_one("#table", DataTable)

    # Loading. Queries run in threads, so a slow one never freezes the screen.

    @work(thread=True)
    def _open(self) -> None:
        try:
            self.file.load()
        except QueryError as error:
            if not get_current_worker().is_cancelled:
                self.call_from_thread(self.exit, return_code=1, message=str(error))
            return
        self.call_from_thread(self._opened)

    def _opened(self) -> None:
        self.loaded = True
        self._show(self.view)

    def _show(self, view: View) -> None:
        if self.loaded:
            self._set_status("Running…")
            self.file.interrupt()
            self._run(view)

    async def action_quit(self) -> None:
        # Python waits for threads before it exits, so don't leave a slow query running.
        self.workers.cancel_all()
        self.file.interrupt()
        self.exit()

    @work(thread=True, exclusive=True, group="query")
    def _run(self, view: View) -> None:
        worker = get_current_worker()
        try:
            outcome = self.file.run(view)
        except QueryError as error:
            outcome = error
        # A newer query cancels this one, and then its results are no longer wanted.
        if not worker.is_cancelled:
            self.call_from_thread(self._finished, view, outcome)

    def _finished(self, view: View, outcome: Result | QueryError) -> None:
        if isinstance(outcome, QueryError):
            self._set_status(str(outcome), error=True)  # the last good results stay
            return
        if view.sql != self.view.sql:
            with self.prevent(Input.Changed):
                self.query_one("#filter", Input).value = view.filter
        same_columns = self.result is not None and self.result.columns == outcome.columns
        cursor_column = self.table.cursor_column if same_columns else 0
        self.view, self.result = view, outcome
        self._fill_table(cursor_column)
        self._fill_columns()
        self._set_status(self._summary())

    # Drawing

    def _fill_table(self, cursor_column: int) -> None:
        table = self.table
        table.clear(columns=True)
        for index, column in enumerate(self.result.columns):
            arrow = ""
            if index == self.view.sort:
                arrow = " ▼" if self.view.descending else " ▲"
            table.add_column(Text(_one_line(column.name) + arrow), key=str(index))
        self._add_rows()
        table.move_cursor(row=0, column=cursor_column)

    def _add_rows(self) -> None:
        start = self.table.row_count
        columns = self.result.columns
        for row in self.result.rows[start : start + CHUNK]:
            self.table.add_row(*(_cell(v, c.is_number) for v, c in zip(row, columns)))

    def _add_rows_if_near_end(self) -> None:
        table = self.table
        if self.result and table.row_count < len(self.result.rows):
            if table.scroll_y + 2 * table.size.height >= table.row_count:
                self._add_rows()

    def _fill_columns(self) -> None:
        text = Text()
        for column in self.result.columns:
            text.append(_one_line(column.name))
            text.append(f"  {column.type.lower()}\n", style="dim")
        self.query_one("#columns", Static).update(text)

    def _summary(self) -> str:
        total, shown = self.result.total, len(self.result.rows)
        summary = f"{total:,} {'row' if total == 1 else 'rows'}"
        if self.view.filter:
            summary += f" matching “{self.view.filter}”"
        if shown < total:
            summary += f", showing the first {MAX_ROWS:,}"
        return summary

    def _set_status(self, message: str, error: bool = False) -> None:
        status = self.query_one("#status", Static)
        status.update(message)
        status.set_class(error, "error")

    # What the user does

    @on(Input.Submitted, "#sql")
    def _sql_entered(self, event: Input.Submitted) -> None:
        # A new query can have different columns, so the filter and sort start again.
        self._show(View(sql=event.value))
        self.table.focus()

    @on(Input.Changed, "#filter")
    def _filter_typed(self, event: Input.Changed) -> None:
        self._show(replace(self.view, filter=event.value))

    @on(Input.Submitted, "#filter")
    def _filter_entered(self) -> None:
        self.table.focus()

    @on(DataTable.HeaderSelected)
    def _header_clicked(self, event: DataTable.HeaderSelected) -> None:
        self._sort_by(event.column_index)

    def action_sort(self) -> None:
        if self.result:
            self._sort_by(self.table.cursor_column)

    def _sort_by(self, column: int) -> None:
        """Cycle a column through ascending, descending, and unsorted."""
        if self.view.sort != column:
            self._show(replace(self.view, sort=column, descending=False))
        elif not self.view.descending:
            self._show(replace(self.view, descending=True))
        else:
            self._show(replace(self.view, sort=None, descending=False))

    def action_toggle_columns(self) -> None:
        self.query_one("#columns").toggle_class("hidden")

    def action_reset(self) -> None:
        self.query_one("#sql", Input).value = DEFAULT_SQL
        with self.prevent(Input.Changed):
            self.query_one("#filter", Input).value = ""
        self._show(View())


def _cell(value: str | None, is_number: bool) -> Text:
    # Text, because the table would read square brackets in a plain string as styling.
    if value is None:
        return Text("null", style="dim italic", justify="right" if is_number else "left")
    text = Text(_one_line(value), justify="right" if is_number else "left")
    text.truncate(MAX_CELL_WIDTH, overflow="ellipsis")
    return text


def _one_line(value: str) -> str:
    return " ".join(value.splitlines()) if value else value


def _enter_users_folder() -> None:
    """Go to the folder the user ran the command in, so relative paths mean what they expect.

    Stello starts apps in their own folder, but leaves PWD as the shell set it.
    """
    folder = os.environ.get("PWD")
    if folder and os.path.isdir(folder):
        os.chdir(folder)


def main() -> None:
    parser = argparse.ArgumentParser(description="Explore a CSV or Parquet file.")
    parser.add_argument("--file", default="sample", help="file to open, or 'sample'")
    args = parser.parse_args()

    _enter_users_folder()
    path = SAMPLE if args.file == "sample" else Path(args.file).expanduser().absolute()
    if not path.is_file():
        parser.error(f"there's no file at {path}")

    app = CsvExplorer(path)
    try:
        app.run()
    finally:
        app.file.close()
    raise SystemExit(app.return_code or 0)


if __name__ == "__main__":
    main()
