"""Reads a CSV or Parquet file with DuckDB, and runs queries on it."""

from __future__ import annotations

import glob
import tempfile
from collections.abc import Iterator
from contextlib import contextmanager
from dataclasses import dataclass
from pathlib import Path

import duckdb

#: What the file is called in SQL.
TABLE = "data"
DEFAULT_SQL = f"SELECT * FROM {TABLE}"

#: The most rows a query shows. Counts always cover every row.
MAX_ROWS = 10_000

_NUMBERS = ("TINYINT", "SMALLINT", "INTEGER", "BIGINT", "HUGEINT", "UTINYINT", "USMALLINT",
            "UINTEGER", "UBIGINT", "UHUGEINT", "FLOAT", "DOUBLE", "DECIMAL")


class QueryError(Exception):
    """A query that can't be run, with a message to show the user."""


@dataclass(frozen=True)
class Column:
    name: str
    type: str

    @property
    def is_number(self) -> bool:
        return self.type.split("(")[0] in _NUMBERS and not self.type.endswith("]")


@dataclass(frozen=True)
class View:
    """What to show: a query, then a text filter and a sort applied to its results."""

    sql: str = DEFAULT_SQL
    filter: str = ""
    sort: int | None = None  # a column's position, from 0
    descending: bool = False


@dataclass(frozen=True)
class Result:
    columns: list[Column]
    rows: list[tuple[str | None, ...]]  # values as text, at most MAX_ROWS of them
    total: int


class DataFile:
    """A data file, to `load` once and then `run` queries on. The file is only ever read."""

    def __init__(self, path: Path) -> None:
        self.path = path
        self._folder = tempfile.TemporaryDirectory(prefix="csv-explorer-")
        # A database on disk, so files larger than memory work.
        self._db = duckdb.connect(str(Path(self._folder.name) / "data.duckdb"))
        self._running: set[duckdb.DuckDBPyConnection] = set()

    def load(self) -> None:
        try:
            with self._connection() as db:
                self._load(db)
        except (duckdb.Error, OSError) as error:
            raise QueryError(f"Couldn't read {self.path}: {_first_line(error)}") from error

    def _load(self, db: duckdb.DuckDBPyConnection) -> None:
        with self.path.open("rb") as file:
            is_parquet = file.read(4) == b"PAR1"
        # DuckDB treats characters such as * in a path as wildcards, unless they're escaped.
        source = "'" + glob.escape(str(self.path)).replace("'", "''") + "'"
        if is_parquet:
            # Quick to query where it is, so there's no need to copy it.
            db.execute(f"CREATE VIEW {TABLE} AS FROM read_parquet({source})")
        else:
            # sample_size=-1 looks at every row to choose types. By default, a value that
            # doesn't fit, far down the file, is an error.
            db.execute(f"CREATE TABLE {TABLE} AS FROM read_csv({source}, sample_size=-1)")

    def run(self, view: View) -> Result:
        try:
            with self._connection() as db:
                return _run(db, view)
        except duckdb.Error as error:
            raise QueryError(_first_line(error)) from error

    def interrupt(self) -> None:
        """Stop whatever is running in other threads. It raises QueryError there."""
        for db in list(self._running):
            db.interrupt()

    @contextmanager
    def _connection(self) -> Iterator[duckdb.DuckDBPyConnection]:
        # Each thread needs a connection of its own, which is what DuckDB calls a cursor.
        with self._db.cursor() as db:
            self._running.add(db)
            try:
                yield db
            finally:
                self._running.discard(db)

    def close(self) -> None:
        self._db.close()
        self._folder.cleanup()


def _run(db: duckdb.DuckDBPyConnection, view: View) -> Result:
    # The line break keeps a comment at the end of the query from hiding the bracket.
    query = f"(\n{_single_query(db, view.sql)}\n)"
    described = db.execute(f"DESCRIBE SELECT * FROM {query}").fetchall()
    columns = [Column(name, type_) for name, type_, *_ in described]

    where, params = "", []
    if view.filter:
        matches = (f"contains(lower(CAST({_quoted(c.name)} AS VARCHAR)), lower(?))" for c in columns)
        where = "WHERE " + " OR ".join(matches)
        params = [view.filter] * len(columns)

    order = ""
    if view.sort is not None:
        direction = "DESC" if view.descending else "ASC"
        order = f"ORDER BY {view.sort + 1} {direction} NULLS LAST"

    # DuckDB turns the values into text, after sorting them by their real types.
    rows = db.execute(
        "SELECT CAST(COLUMNS(*) AS VARCHAR) FROM "
        f"(SELECT * FROM {query} {where} {order} LIMIT {MAX_ROWS})",
        params,
    ).fetchall()
    total = len(rows)
    if total == MAX_ROWS:
        (total,) = db.execute(f"SELECT count(*) FROM {query} {where}", params).fetchone()
    return Result(columns, rows, total)


def _single_query(db: duckdb.DuckDBPyConnection, sql: str) -> str:
    statements = db.extract_statements(sql)
    if not statements:
        raise QueryError("Type a query first.")
    if len(statements) > 1:
        raise QueryError("Run one query at a time.")
    # PIVOT is a query too, but DuckDB reports it as MULTI.
    if statements[0].type not in (duckdb.StatementType.SELECT, duckdb.StatementType.MULTI):
        raise QueryError("Only queries that read data can run here, such as SELECT.")
    return _before_semicolon(statements[0].query)


def _before_semicolon(sql: str) -> str:
    # The tokenizer tells a real semicolon from one inside quotes. It counts in bytes.
    encoded = sql.encode()
    for position, _ in duckdb.tokenize(sql):
        if encoded[position : position + 1] == b";":
            return encoded[:position].decode()
    return sql


def _quoted(name: str) -> str:
    return '"' + name.replace('"', '""') + '"'


def _first_line(error: Exception) -> str:
    return str(error).strip().splitlines()[0]
