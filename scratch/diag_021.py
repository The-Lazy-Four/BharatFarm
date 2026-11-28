from pathlib import Path
import psycopg2

env = dict(l.split("=", 1) for l in Path(".env").read_text().splitlines() if l.strip() and not l.startswith("#") and "=" in l)
with psycopg2.connect(env["SUPABASE_DB_URL"]) as c:
    with c.cursor() as cur:
        for t in ("market_arrivals", "mandi_price_records"):
            cur.execute("SELECT column_name, is_nullable, column_default FROM information_schema.columns WHERE table_schema=%s AND table_name=%s ORDER BY ordinal_position", ("public", t))
            print(f"=== {t} ===")
            for r in cur.fetchall():
                print(" ", r)
        print("=== transport_vehicles policies ===")
        cur.execute("SELECT policyname, cmd, qual, with_check FROM pg_policies WHERE schemaname=%s AND tablename=%s", ("public", "transport_vehicles"))
        for r in cur.fetchall():
            print(" ", r)
        print("=== verification triggers ===")
        cur.execute("SELECT tgname, tgrelid::regclass, pg_get_triggerdef(oid) FROM pg_trigger WHERE tgname LIKE '%verif%' AND NOT tgisinternal")
        for r in cur.fetchall():
            print(" ", r)
        print("=== verification function ===")
        cur.execute("SELECT proname, pg_get_functiondef(oid) FROM pg_proc WHERE proname LIKE '%verif%'")
        for r in cur.fetchall():
            print(" ", r[0])
            print(r[1])
