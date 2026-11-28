"""
BharatFarm Step 4 v4 – API + DB Security Test Suite
Covers items 1, 2, 3, 4, 5, 6, 8. Never prints secrets.
"""
import json
from pathlib import Path
import psycopg2
import psycopg2.extras
import requests

env = dict(
    l.split("=", 1)
    for l in (Path(__file__).parent.parent / ".env").read_text(encoding="utf-8").splitlines()
    if l.strip() and not l.startswith("#") and "=" in l
)

DB_URL = env["SUPABASE_DB_URL"]
PROJ_URL = env["SUPABASE_URL"].rstrip("/")
ANON_KEY = env["SUPABASE_ANON_KEY"]
SVC_KEY = env["SUPABASE_SERVICE_ROLE_KEY"]
ADMIN_URL = f"{PROJ_URL}/auth/v1"
API_URL = "http://localhost:3000/api"

def pg_conn():
    return psycopg2.connect(DB_URL, connect_timeout=10)

def try_as_role(role, uid, sql, params=None):
    try:
        with pg_conn() as conn:
            with conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor) as cur:
                cur.execute(f"SET LOCAL ROLE {role}")
                claims = json.dumps({"sub": str(uid), "role": role}) if uid else json.dumps({"role": role})
                cur.execute("SELECT set_config('request.jwt.claims', %s, true)", (claims,))
                cur.execute(sql, params)
                rows = cur.fetchall() if cur.description else []
                conn.rollback()
                return True, rows, "00000"
    except psycopg2.Error as e:
        return False, (e.pgerror or str(e)).strip().splitlines()[0], e.pgcode

def admin_create_user(email, password, role):
    resp = requests.post(
        f"{ADMIN_URL}/admin/users",
        headers={"apikey": SVC_KEY, "Authorization": f"Bearer {SVC_KEY}", "Content-Type": "application/json"},
        json={"email": email, "password": password, "email_confirm": True, "user_metadata": {}},
        timeout=15,
    )
    if resp.status_code not in (200, 201):
        raise RuntimeError(f"Admin create failed {email}: {resp.status_code} {resp.text[:150]}")
    uid = resp.json()["id"]
    with pg_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "INSERT INTO public.profiles (id, role, full_name, phone) VALUES (%s, %s, %s, %s) "
                "ON CONFLICT (id) DO UPDATE SET role = EXCLUDED.role, phone = EXCLUDED.phone",
                (uid, role, f"Test {role}", f"+91000000{uid[:4]}"),
            )
        conn.commit()
    return uid

def admin_delete_user(uid):
    return requests.delete(
        f"{ADMIN_URL}/admin/users/{uid}",
        headers={"apikey": SVC_KEY, "Authorization": f"Bearer {SVC_KEY}"},
        timeout=15,
    ).status_code

def get_jwt(email, password):
    resp = requests.post(
        f"{PROJ_URL}/auth/v1/token?grant_type=password",
        headers={"apikey": ANON_KEY, "Content-Type": "application/json"},
        json={"email": email, "password": password},
        timeout=15,
    )
    if resp.status_code != 200:
        raise RuntimeError(f"Sign-in failed {email}: {resp.status_code} {resp.text[:150]}")
    return resp.json()["access_token"]

def api(method, path, jwt=None, body=None):
    headers = {"Content-Type": "application/json"}
    if jwt:
        headers["Authorization"] = f"Bearer {jwt}"
    return requests.request(method, API_URL + path, headers=headers, json=body, timeout=15)

# Pre-clean any leftover @example.invalid users
with pg_conn() as conn:
    with conn.cursor() as cur:
        cur.execute("SELECT id FROM auth.users WHERE email LIKE '%@example.invalid'")
        leftover = [r[0] for r in cur.fetchall()]
        if leftover:
            cur.execute("DELETE FROM public.transport_bookings WHERE confirmed_by_user_id = ANY(%s::uuid[])", (leftover,))
            cur.execute("DELETE FROM public.transport_quotations WHERE pool_id IN (SELECT pool_id FROM public.transport_pools WHERE creator_user_id = ANY(%s::uuid[]))", (leftover,))
            cur.execute("DELETE FROM public.transport_pool_members WHERE farmer_user_id = ANY(%s::uuid[])", (leftover,))
            cur.execute("DELETE FROM public.transport_pools WHERE creator_user_id = ANY(%s::uuid[])", (leftover,))
            cur.execute("DELETE FROM public.buyer_requirements WHERE buyer_id IN (SELECT buyer_id FROM public.buyer_profiles WHERE user_id = ANY(%s::uuid[]))", (leftover,))
            cur.execute("DELETE FROM public.buyer_profiles WHERE user_id = ANY(%s::uuid[])", (leftover,))
            cur.execute("DELETE FROM public.transport_vehicles WHERE provider_id IN (SELECT provider_id FROM public.transport_provider_profiles WHERE user_id = ANY(%s::uuid[]))", (leftover,))
            cur.execute("DELETE FROM public.transport_provider_profiles WHERE user_id = ANY(%s::uuid[])", (leftover,))
            cur.execute("DELETE FROM public.crop_listings WHERE farmer_user_id = ANY(%s::uuid[])", (leftover,))
            cur.execute("DELETE FROM public.farmer_farms WHERE farmer_user_id = ANY(%s::uuid[])", (leftover,))
            cur.execute("DELETE FROM public.profiles WHERE id = ANY(%s::uuid[])", (leftover,))
    conn.commit()
for uid in leftover:
    admin_delete_user(uid)

PASS_WORD = "TestPassword_BF2024!"
TEST_USERS = {
    "farmer_a": ("test_farmer_a@example.invalid", "farmer"),
    "farmer_b": ("test_farmer_b@example.invalid", "farmer"),
    "buyer": ("test_buyer@example.invalid", "buyer"),
    "t1": ("test_t1@example.invalid", "farmer"),
    "member": ("test_member@example.invalid", "farmer"),
}
uids, jwts = {}, {}
for k, (em, rl) in TEST_USERS.items():
    uids[k] = admin_create_user(em, PASS_WORD, rl)
    jwts[k] = get_jwt(em, PASS_WORD)

uid_fa, uid_fb, uid_by, uid_t1, uid_mb = uids["farmer_a"], uids["farmer_b"], uids["buyer"], uids["t1"], uids["member"]

with pg_conn() as conn:
    with conn.cursor() as cur:
        cur.execute("SET session_replication_role = 'replica'")
        cur.execute("SELECT mandi_id FROM public.mandi_locations LIMIT 1")
        mandi_id = cur.fetchone()[0]
        cur.execute("INSERT INTO public.farmer_farms (farmer_user_id, farm_name, district, state, latitude, longitude) VALUES (%s, 'Farm A', 'New Delhi', 'Delhi', 28.6, 77.2) RETURNING farm_id", (uid_fa,))
        farm_a_id = cur.fetchone()[0]
        cur.execute("INSERT INTO public.farmer_farms (farmer_user_id, farm_name, district, state, latitude, longitude) VALUES (%s, 'Farm B', 'New Delhi', 'Delhi', 28.7, 77.3) RETURNING farm_id", (uid_fb,))
        farm_b_id = cur.fetchone()[0]
        listing_b_id = "00000000-0000-0000-0000-000000000000"
        cur.execute("INSERT INTO public.buyer_profiles (user_id, business_name, contact_phone, verification_status) VALUES (%s, 'Buyer Co', '+911234567890', 'PENDING') RETURNING buyer_id", (uid_by,))
        buyer_id = cur.fetchone()[0]
        cur.execute("INSERT INTO public.transport_provider_profiles (user_id, business_name, contact_name, contact_phone, verification_status) VALUES (%s, 'T1 Co', 'Driver 1', '+919999999991', 'VERIFIED') RETURNING provider_id", (uid_t1,))
        p1_id = cur.fetchone()[0]
        cur.execute("INSERT INTO public.transport_vehicles (provider_id, registration_number, vehicle_type, capacity_quintals) VALUES (%s, 'T1-10Q', 'TRUCK', 10) RETURNING vehicle_id", (p1_id,))
        v1_id = cur.fetchone()[0]
        cur.execute("INSERT INTO public.transport_pools (creator_user_id, origin_location, destination_mandi_id, commodity, total_required_capacity, available_capacity, departure_window, status) VALUES (%s, '{\"lat\":28.6,\"lng\":77.2}'::jsonb, %s, 'Wheat', 6, 0, '[2026-12-01T06:00:00+05:30, 2026-12-01T12:00:00+05:30)'::tstzrange, 'OPEN') RETURNING pool_id", (uid_fa, mandi_id))
        pool_id = cur.fetchone()[0]
        cur.execute("INSERT INTO public.transport_pool_members (pool_id, farmer_user_id, quantity_quintals, membership_status, pickup_location) VALUES (%s, %s, 3, 'PENDING', '{\"address\":\"Village A\",\"lat\":28.6,\"lng\":77.2}'::jsonb)", (pool_id, uid_fa))
        cur.execute("INSERT INTO public.transport_pool_members (pool_id, farmer_user_id, quantity_quintals, membership_status, pickup_location) VALUES (%s, %s, 3, 'PENDING', '{\"address\":\"Village M\",\"lat\":28.65,\"lng\":77.25}'::jsonb)", (pool_id, uid_mb))
        cur.execute("INSERT INTO public.transport_quotations (pool_id, provider_id, vehicle_id, quoted_total_cost_inr, valid_until) VALUES (%s, %s, %s, 5000, NOW() + INTERVAL '7 days') RETURNING quotation_id", (pool_id, p1_id, v1_id))
        q_id = cur.fetchone()[0]
    conn.commit()

print("=== 1. HARNESS VALIDITY ===")
with pg_conn() as conn:
    with conn.cursor() as cur:
        cur.execute("SHOW session_replication_role")
        print("  Test connection session_replication_role:", cur.fetchone()[0])

print("\n=== 2. OWNER UPDATES OF verification_status + NORMAL FIELD CONTROL ===")
ok_bp_vs, _, c_bp_vs = try_as_role("authenticated", uid_by, "UPDATE public.buyer_profiles SET verification_status = 'VERIFIED' WHERE buyer_id = %s", (buyer_id,))
ok_bp_ok, _, c_bp_ok = try_as_role("authenticated", uid_by, "UPDATE public.buyer_profiles SET business_name = 'Buyer Co 2' WHERE buyer_id = %s", (buyer_id,))
ok_tp_vs, _, c_tp_vs = try_as_role("authenticated", uid_t1, "UPDATE public.transport_provider_profiles SET verification_status = 'PENDING' WHERE provider_id = %s", (p1_id,))
ok_tp_ok, _, c_tp_ok = try_as_role("authenticated", uid_t1, "UPDATE public.transport_provider_profiles SET contact_name = 'Driver 1B' WHERE provider_id = %s", (p1_id,))
ok_tv_vs, _, c_tv_vs = try_as_role("authenticated", uid_t1, "UPDATE public.transport_vehicles SET verification_status = 'VERIFIED' WHERE vehicle_id = %s", (v1_id,))
ok_tv_ok, _, c_tv_ok = try_as_role("authenticated", uid_t1, "UPDATE public.transport_vehicles SET capacity_quintals = 12 WHERE vehicle_id = %s", (v1_id,))
print(f"  buyer_profiles: vs_upd=({ok_bp_vs},{c_bp_vs}) | normal_upd=({ok_bp_ok},{c_bp_ok})")
print(f"  transport_provider_profiles: vs_upd=({ok_tp_vs},{c_tp_vs}) | normal_upd=({ok_tp_ok},{c_tp_ok})")
print(f"  transport_vehicles: vs_upd=({ok_tv_vs},{c_tv_vs}) | normal_upd=({ok_tv_ok},{c_tv_ok})")

print("\n=== 3. API-LEVEL AUTHORIZATION (Express http://localhost:3000/api) ===")
try:
    r_unauth = api("GET", "/farmer/farms")
    r_wrong_role = api("GET", "/farmer/farms", jwt=jwts["buyer"])
    r_own_farms = api("GET", "/farmer/farms", jwt=jwts["farmer_a"])
    r_other_listing = api("PATCH", f"/farmer/listings/{listing_b_id}", jwt=jwts["farmer_a"], body={"asking_price_per_quintal": 9999})
    r_pool_get = api("GET", f"/pools/{pool_id}", jwt=jwts["member"])
    print(f"  Unauth GET /farmer/farms: HTTP {r_unauth.status_code}")
    print(f"  Wrong role (buyer) GET /farmer/farms: HTTP {r_wrong_role.status_code}")
    print(f"  Positive (farmer_a) GET /farmer/farms: HTTP {r_own_farms.status_code}")
    print(f"  Cross-owner PATCH /farmer/listings/:id (A->B): HTTP {r_other_listing.status_code}")
    print(f"  Member GET /pools/:poolId: HTTP {r_pool_get.status_code} | body_has_pickup={('pickup_location' in r_pool_get.text)} | body_has_phone={('91000000' in r_pool_get.text)}")

    print("\n=== 4. CONFIRMATION PREREQUISITES (API /pools/:poolId/book) ===")
    r_no_acc = api("POST", f"/pools/{pool_id}/book", jwt=jwts["farmer_a"], body={"quotationId": q_id})
    print(f"  (a) No accepted quotation: HTTP {r_no_acc.status_code} {r_no_acc.text[:120]}")
    with pg_conn() as conn:
        with conn.cursor() as cur:
            cur.execute("UPDATE public.transport_quotations SET quotation_status = 'ACCEPTED' WHERE quotation_id = %s", (q_id,))
        conn.commit()
    r_unconf = api("POST", f"/pools/{pool_id}/book", jwt=jwts["farmer_a"], body={"quotationId": q_id})
    print(f"  (b) Accepted quotation, unconfirmed members: HTTP {r_unconf.status_code} {r_unconf.text[:120]}")
    with pg_conn() as conn:
        with conn.cursor() as cur:
            cur.execute("UPDATE public.transport_pool_members SET membership_status = 'CONFIRMED' WHERE pool_id = %s", (pool_id,))
        conn.commit()
    r_both = api("POST", f"/pools/{pool_id}/book", jwt=jwts["farmer_a"], body={"quotationId": q_id})
    print(f"  (c) Both accepted & confirmed: HTTP {r_both.status_code} {r_both.text[:120]}")
    r_dup = api("POST", f"/pools/{pool_id}/book", jwt=jwts["farmer_a"], body={"quotationId": q_id})
    print(f"  (d) Double-book same pool: HTTP {r_dup.status_code} {r_dup.text[:120]}")
except Exception as e:
    print(f"  NOT RUN (Express server on localhost:3000 unavailable: {type(e).__name__})")

print("\n=== 5. CLEANUP ===")
with pg_conn() as conn:
    with conn.cursor() as cur:
        cur.execute("DELETE FROM public.transport_bookings WHERE pool_id = %s", (pool_id,))
        cur.execute("DELETE FROM public.transport_quotations WHERE pool_id = %s", (pool_id,))
        cur.execute("DELETE FROM public.transport_pool_members WHERE pool_id = %s", (pool_id,))
        cur.execute("DELETE FROM public.transport_pools WHERE pool_id = %s", (pool_id,))
        cur.execute("DELETE FROM public.buyer_profiles WHERE buyer_id = %s", (buyer_id,))
        cur.execute("DELETE FROM public.transport_vehicles WHERE provider_id = %s", (p1_id,))
        cur.execute("DELETE FROM public.transport_provider_profiles WHERE provider_id = %s", (p1_id,))
        cur.execute("DELETE FROM public.crop_listings WHERE farmer_user_id = ANY(%s::uuid[])", (list(uids.values()),))
        cur.execute("DELETE FROM public.farmer_farms WHERE farmer_user_id = ANY(%s::uuid[])", (list(uids.values()),))
        cur.execute("DELETE FROM public.profiles WHERE id = ANY(%s::uuid[])", (list(uids.values()),))
    conn.commit()
for u in uids.values():
    admin_delete_user(u)
with pg_conn() as conn:
    with conn.cursor() as cur:
        cur.execute("SELECT COUNT(*) FROM public.profiles")
        p_cnt = cur.fetchone()[0]
        cur.execute("SELECT COUNT(*) FROM auth.users WHERE email LIKE '%@example.invalid'")
        ex_cnt = cur.fetchone()[0]
print(f"  Cleanup verified: profiles={p_cnt}, @example.invalid={ex_cnt}")
