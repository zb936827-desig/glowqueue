"""SQLite data layer for GlowQueue (plain sqlite3, no ORM)."""

import sqlite3
from contextlib import contextmanager
from pathlib import Path

DB_PATH = Path(__file__).parent / "parlour.db"

STARTING_SERVICES = [
    ("Haircut", 30, 800),
    ("Facial", 45, 2000),
    ("Manicure", 40, 1200),
    ("Threading", 10, 200),
]

SCHEMA = """
CREATE TABLE IF NOT EXISTS services (
    id      INTEGER PRIMARY KEY,
    name    TEXT    NOT NULL,
    minutes INTEGER NOT NULL,
    price   INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS tokens (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    client_name TEXT    NOT NULL,
    service_id  INTEGER NOT NULL REFERENCES services (id),
    status      TEXT    NOT NULL DEFAULT 'waiting'
                CHECK (status IN ('waiting', 'done'))
);
"""


@contextmanager
def get_db():
    """Open the database, save changes at the end, always close it."""
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def init_db():
    """Create the tables and add the starting services (only if empty)."""
    with get_db() as conn:
        conn.executescript(SCHEMA)
        count = conn.execute("SELECT COUNT(*) FROM services").fetchone()[0]
        if count == 0:
            conn.executemany(
                "INSERT INTO services (name, minutes, price) VALUES (?, ?, ?)",
                STARTING_SERVICES,
            )

def list_services():
    """Saari services ki list wapas do."""
    with get_db() as conn:
        rows = conn.execute(
            "SELECT id, name, minutes, price FROM services ORDER BY id"
        ).fetchall()
    return [dict(row) for row in rows]            

def create_token(client_name, service_id):
    """Client ko token do aur wait time batao."""
    with get_db() as conn:
        # Pehle check karo ke service maujood hai ya nahi
        service = conn.execute(
            "SELECT id FROM services WHERE id = ?", (service_id,)
        ).fetchone()
        if service is None:
            return None  # service nahi mili

        # Wait time = abhi waiting wale sab logon ke minutes ka total
        wait_minutes = conn.execute(
            """
            SELECT COALESCE(SUM(s.minutes), 0)
            FROM tokens t JOIN services s ON s.id = t.service_id
            WHERE t.status = 'waiting'
            """
        ).fetchone()[0]

        # Naya token save karo
        cursor = conn.execute(
            "INSERT INTO tokens (client_name, service_id) VALUES (?, ?)",
            (client_name, service_id),
        )
        return {"token": cursor.lastrowid, "wait_minutes": wait_minutes}

def get_queue():
    """Wait karne wale clients ki list do, purana pehle."""
    with get_db() as conn:
        rows = conn.execute(
            """
            SELECT t.id AS token, t.client_name, s.name AS service, s.minutes
            FROM tokens t JOIN services s ON s.id = t.service_id
            WHERE t.status = 'waiting'
            ORDER BY t.id ASC
            """
        ).fetchall()
    return [dict(row) for row in rows]    

class TokenNotFound(Exception):
    """Is number ka token maujood nahi."""


class TokenAlreadyDone(Exception):
    """Ye token pehle hi Done ho chuka hai."""


def mark_done(token_id):
    """Token ko Done mark karo."""
    with get_db() as conn:
        row = conn.execute(
            "SELECT status FROM tokens WHERE id = ?", (token_id,)
        ).fetchone()
        if row is None:
            raise TokenNotFound(token_id)
        if row["status"] == "done":
            raise TokenAlreadyDone(token_id)
        conn.execute("UPDATE tokens SET status = 'done' WHERE id = ?", (token_id,))
    return {"token": token_id, "status": "done"}