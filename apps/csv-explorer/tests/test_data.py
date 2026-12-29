from pathlib import Path

import duckdb
import pytest

import data
from data import DataFile, QueryError, View


@pytest.fixture
def open_csv(tmp_path):
    opened = []

    def open_(text: str, name: str = "test.csv") -> DataFile:
        path = tmp_path / name
        path.write_text(text)
        file = DataFile(path)
        opened.append(file)
        file.load()
        return file

    yield open_
    for file in opened:
        file.close()


PEOPLE = "name,age,city\nAda,36,London\nBo,9,Boulder\nCy,,London\n"


def names(file: DataFile, **view) -> list[str]:
    return [row[0] for row in file.run(View(**view)).rows]


def test_reads_columns_types_and_nulls(open_csv):
    result = open_csv(PEOPLE).run(View())
    assert [(c.name, c.type) for c in result.columns] == [
        ("name", "VARCHAR"), ("age", "BIGINT"), ("city", "VARCHAR"),
    ]
    assert [c.is_number for c in result.columns] == [False, True, False]
    assert result.rows[2] == ("Cy", None, "London")
    assert result.total == 3


def test_filter_ignores_case_and_searches_every_column(open_csv):
    file = open_csv(PEOPLE)
    assert names(file, filter="LONDON") == ["Ada", "Cy"]
    assert names(file, filter="36") == ["Ada"]
    assert names(file, filter="%") == []


def test_sorts_numbers_as_numbers_with_nulls_last(open_csv):
    file = open_csv(PEOPLE)
    assert names(file, sort=1) == ["Bo", "Ada", "Cy"]
    assert names(file, sort=1, descending=True) == ["Ada", "Bo", "Cy"]


def test_filter_and_sort_apply_to_query_results(open_csv):
    file = open_csv(PEOPLE)
    sql = "SELECT city, count(*) AS n FROM data GROUP BY city; -- by city"
    assert file.run(View(sql=sql, sort=1, descending=True)).rows == [("London", "2"), ("Boulder", "1")]
    assert names(file, sql=sql, filter="boul") == ["Boulder"]


@pytest.mark.parametrize("sql", ["SUMMARIZE data", "PIVOT data ON city USING count(*)", "FROM data"])
def test_other_kinds_of_query_work(open_csv, sql):
    assert open_csv(PEOPLE).run(View(sql=sql)).rows


@pytest.mark.parametrize(
    ("sql", "message"),
    [
        ("", "Type a query"),
        ("SELECT 1; SELECT 2", "one query"),
        ("DROP TABLE data", "Only queries that read"),
        ("COPY data TO 'out.csv'", "Only queries that read"),
        ("SELECT nope FROM data", "nope"),
        ("SELEC", "syntax error"),
    ],
)
def test_bad_queries_are_explained(open_csv, sql, message):
    with pytest.raises(QueryError, match=message):
        open_csv(PEOPLE).run(View(sql=sql))


def test_semicolons_in_quotes_are_kept(open_csv):
    assert open_csv(PEOPLE).run(View(sql="SELECT 'é;' AS a ; -- done; really")).rows == [("é;",)]


def test_counts_every_row_but_returns_a_limited_number(open_csv, monkeypatch):
    monkeypatch.setattr(data, "MAX_ROWS", 10)
    result = open_csv("n\n" + "\n".join(map(str, range(50)))).run(View())
    assert (len(result.rows), result.total) == (10, 50)


def test_a_late_value_of_another_type_is_not_an_error(open_csv):
    result = open_csv("n,m\n" + "1,2\n" * 30_000 + "x,2\n").run(View())
    assert result.columns[0].type == "VARCHAR"


def test_unusual_file_and_column_names(open_csv):
    file = open_csv('"a ""b""",a.b\n1,2\n', name="it's [1] *.csv")
    assert names(file, filter="1") == ["1"]


def test_reads_parquet_whatever_its_name(tmp_path: Path):
    path = tmp_path / "numbers.data"
    duckdb.sql("SELECT 42 AS n").write_parquet(str(path))
    file = DataFile(path)
    file.load()
    assert file.run(View()).rows == [("42",)]
    file.close()
