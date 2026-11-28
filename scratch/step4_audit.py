"""Grant matrix, policy audit, and final row counts for Step 4."""
from pathlib import Path
import psycopg2, psycopg2.extras

env = dict(l.split("=", 1) for l in (Path(__file__).parent.parent / ".env").read_text(encoding="utf-8").splitlines()
           if l.strip() and not l.startswith("#") and "=" in l)

with psycopg2.connect(env["SUPABASE_DB_URL"]) as c:
    with c.cursor(cursor_factory=psycopg2.extras.RealDictCursor) as cur:

        print("=== GRANT MATRIX (anon / authenticated / service_role) ===")
        cur.execute("""
            SELECT table_name, grantee,
                   array_agg(privilege_type ORDER BY privilege_type) as privs
            FROM information_schema.table_privileges
            WHERE table_schema = 'public'
              AND grantee IN ('authenticated', 'anon', 'service_role')
            GROUP BY table_name, grantee
            ORDER BY table_name, grantee
        """)
        for r in cur.fetchall():
            print(f"  {r['table_name']:<40} {r['grantee']:<20} {r['privs']}")

        print()
        print("=== POLICIES REWRITTEN IN 018 (transport_pools, transport_pool_members) ===")
        cur.execute("""
            SELECT tablename, policyname, cmd, roles, qual, with_check
            FROM pg_policies
            WHERE schemaname = 'public'
              AND tablename IN ('transport_pools', 'transport_pool_members')
            ORDER BY tablename, policyname
        """)
        for r in cur.fetchall():
            print(f"  [{r['tablename']}] {r['policyname']} ({r['cmd']}):")
            print(f"    USING:      {r['qual']}")
            print(f"    WITH_CHECK: {r['with_check']}")

        print()
        print("=== USING (true) ON SENSITIVE PERSONAL DATA TABLES ===")
        sensitive = (
            "profiles", "farmer_farms", "buyer_profiles",
            "transport_provider_profiles", "transport_pool_members",
            "transport_vehicles", "transport_bookings", "expenses", "crop_listings",
        )
        cur.execute("""
            SELECT tablename, policyname, cmd
            FROM pg_policies
            WHERE schemaname = 'public'
              AND (qual = 'true' OR with_check = 'true')
              AND tablename = ANY(%s)
            ORDER BY tablename
        """, (list(sensitive),))
        rows = cur.fetchall()
        print(f"  Count on personal-data tables: {len(rows)}  (must be 0)")
        for r in rows:
            print("  VIOLATION:", dict(r))

        print()
        print("=== ALL PUBLIC TABLE ROW COUNTS ===")
        cur.execute("""
            SELECT table_name FROM information_schema.tables
            WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
            ORDER BY table_name
        """)
        tables = [r["table_name"] for r in cur.fetchall()]

    with c.cursor() as cur:
        for t in tables:
            cur.execute(f'SELECT COUNT(*) FROM public."{t}"')
            print(f"  {t:<45} {cur.fetchone()[0]}")
        cur.execute("SELECT COUNT(*) FROM auth.users WHERE email LIKE '%@example.invalid'")
        print(f"  auth.users @example.invalid:              {cur.fetchone()[0]}")
