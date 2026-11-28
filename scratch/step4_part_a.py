"""Part A: Verify Migration 018 (grant matrix, policies, column privacy, 42P17 fix)."""
from pathlib import Path
from collections import defaultdict
import psycopg2
import psycopg2.extras
import requests

env_path = Path(__file__).parent.parent / ".env"
env = {}
for line in env_path.read_text(encoding="utf-8").splitlines():
    line = line.strip()
    if line and not line.startswith("#") and "=" in line:
        k, v = line.split("=", 1)
        env[k.strip()] = v.strip()

DB_URL = env["SUPABASE_DB_URL"]
PROJ_URL = env["SUPABASE_URL"].rstrip("/")
ANON_KEY = env["SUPABASE_ANON_KEY"]
SVC_KEY = env["SUPABASE_SERVICE_ROLE_KEY"]

def pg_query(sql):
    with psycopg2.connect(DB_URL, connect_timeout=10) as conn:
        with conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor) as cur:
            cur.execute(sql)
            return cur.fetchall()

print("=== A1. GRANT MATRIX (public schema) ===")
grants = pg_query("""
    SELECT table_name, grantee, privilege_type
    FROM information_schema.table_privileges
    WHERE table_schema = 'public'
      AND grantee IN ('authenticated', 'anon', 'service_role')
    ORDER BY table_name, grantee, privilege_type
""")
gmap = defaultdict(lambda: defaultdict(list))
for g in grants:
    gmap[g["table_name"]][g["grantee"]].append(g["privilege_type"])
for tbl in sorted(gmap):
    parts = [f"{gr}=[{','.join(sorted(gmap[tbl][gr]))}]" for gr in sorted(gmap[tbl])]
    print(f"  {tbl:<38} " + " | ".join(parts))

print("\n=== A2. POLICIES ON transport_pools & transport_pool_members ===")
pols = pg_query("""
    SELECT tablename, policyname, cmd, qual
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename IN ('transport_pools', 'transport_pool_members')
    ORDER BY tablename, policyname
""")
for p in pols:
    print(f"  [{p['tablename']}] {p['policyname']} ({p['cmd']}): {p['qual']}")

print("\n=== A3. COLUMN PRIVILEGES ON SENSITIVE COLUMNS ===")
cprivs = pg_query("""
    SELECT table_name, column_name, grantee, privilege_type
    FROM information_schema.column_privileges
    WHERE table_schema = 'public'
      AND column_name IN ('pickup_location','phone','contact_phone','latitude','longitude')
      AND grantee IN ('authenticated','anon','PUBLIC')
    ORDER BY table_name, column_name, grantee
""")
for cp in cprivs:
    print(f"  {cp['table_name']}.{cp['column_name']} -> {cp['grantee']}: {cp['privilege_type']}")

print("\n=== A4. transport_pool_member_aggregates HTTP CHECK ===")
r = requests.get(
    f"{PROJ_URL}/rest/v1/transport_pool_member_aggregates?select=*&limit=1",
    headers={"apikey": ANON_KEY, "Authorization": f"Bearer {SVC_KEY}"},
    timeout=10,
)
print(f"  HTTP {r.status_code} | body={r.text[:150]}")
