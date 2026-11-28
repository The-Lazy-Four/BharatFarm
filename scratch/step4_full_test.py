"""Full JWT Test Suite for BharatFarm Step 4. Never prints secrets."""
import sys
import threading
from pathlib import Path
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
ADMIN_URL = f"{PROJ_URL}/auth/v1"

def pg_conn():
    return psycopg2.connect(DB_URL, connect_timeout=10)

def rest(method, path, jwt=None, body=None, prefer="return=representation"):
    key = SVC_KEY if jwt is None else jwt
    headers = {
        "apikey": ANON_KEY,
        "Authorization": f"Bearer {key}",
        "Content-Type": "application/json",
        "Prefer": prefer,
    }
    return requests.request(method, PROJ_URL + "/rest/v1" + path, headers=headers, json=body, timeout=15)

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
                "ON CONFLICT (id) DO UPDATE SET role = EXCLUDED.role",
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

results = []
def report(check, expected, actual, pos_ctrl, status):
    results.append((check, expected, actual, pos_ctrl, status))
    print(f"  [{status}] {check} | exp={expected} | act={actual} | pos={pos_ctrl}")

PASS_WORD = "TestPassword_BF2024!"
TEST_USERS = {
    "farmer_a": ("test_farmer_a@example.invalid", "farmer"),
    "farmer_b": ("test_farmer_b@example.invalid", "farmer"),
    "buyer": ("test_buyer@example.invalid", "buyer"),
    "transporter": ("test_transporter@example.invalid", "farmer"),
    "member": ("test_member@example.invalid", "farmer"),
    "admin": ("test_admin@example.invalid", "admin"),
}

uids, jwts = {}, {}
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
            cur.execute("DELETE FROM public.farmer_farms WHERE farmer_user_id = ANY(%s::uuid[])", (leftover,))
            cur.execute("DELETE FROM public.profiles WHERE id = ANY(%s::uuid[])", (leftover,))
    conn.commit()
for uid in leftover:
    admin_delete_user(uid)

print("=== B0. Creating 6 synthetic users ===")
for k, (em, rl) in TEST_USERS.items():
    uids[k] = admin_create_user(em, PASS_WORD, rl)
    jwts[k] = get_jwt(em, PASS_WORD)
    print(f"  {k}: uid={uids[k]}")

uid_fa, uid_fb, uid_by, uid_tr, uid_mb, uid_ad = (
    uids["farmer_a"], uids["farmer_b"], uids["buyer"], uids["transporter"], uids["member"], uids["admin"]
)

print("\n=== B1. Seeding test data via service_role ===")
farm_a_id = farm_b_id = buyer_profile_id = provider_id = vehicle_id = vehicle_small_id = pool_id = quotation_id = None

with pg_conn() as conn:
    with conn.cursor() as cur:
        cur.execute("SELECT mandi_id FROM public.mandi_locations LIMIT 1")
        row = cur.fetchone()
        mandi_id = row[0] if row else None
        if not mandi_id:
            cur.execute(
                "INSERT INTO public.mandi_locations (market_name, state, district, latitude, longitude, coordinate_source) "
                "VALUES ('Test Mandi', 'Delhi', 'New Delhi', 28.61, 77.23, 'MANUAL') RETURNING mandi_id"
            )
            mandi_id = cur.fetchone()[0]

        cur.execute(
            "INSERT INTO public.farmer_farms (farmer_user_id, farm_name, district, state, latitude, longitude) "
            "VALUES (%s, 'TestFarm A', 'New Delhi', 'Delhi', 28.6, 77.2) RETURNING farm_id", (uid_fa,)
        )
        farm_a_id = cur.fetchone()[0]
        cur.execute(
            "INSERT INTO public.farmer_farms (farmer_user_id, farm_name, district, state, latitude, longitude) "
            "VALUES (%s, 'TestFarm B', 'New Delhi', 'Delhi', 28.7, 77.3) RETURNING farm_id", (uid_fb,)
        )
        farm_b_id = cur.fetchone()[0]
        cur.execute(
            "INSERT INTO public.buyer_profiles (user_id, business_name, contact_phone, verification_status) "
            "VALUES (%s, 'TestBuyer Co', '+911234567890', 'PENDING') RETURNING buyer_id", (uid_by,)
        )
        buyer_profile_id = cur.fetchone()[0]
        cur.execute(
            "INSERT INTO public.buyer_requirements (buyer_id, commodity, required_quantity_kg, offered_price_per_kg, valid_until) "
            "VALUES (%s, 'Wheat', 5000, 23.0, NOW() + INTERVAL '7 days')", (buyer_profile_id,)
        )
        cur.execute(
            "INSERT INTO public.transport_provider_profiles (user_id, business_name, contact_name, contact_phone, verification_status) "
            "VALUES (%s, 'TestTransport', 'Test Driver', '+919999999999', 'PENDING') RETURNING provider_id", (uid_tr,)
        )
        provider_id = cur.fetchone()[0]
        cur.execute(
            "INSERT INTO public.transport_vehicles (provider_id, registration_number, vehicle_type, capacity_quintals) "
            "VALUES (%s, 'TEST01AA9999', 'TRUCK', 10) RETURNING vehicle_id", (provider_id,)
        )
        vehicle_id = cur.fetchone()[0]
        cur.execute(
            "INSERT INTO public.transport_vehicles (provider_id, registration_number, vehicle_type, capacity_quintals) "
            "VALUES (%s, 'TEST02BB8888', 'MINI_TRUCK', 1) RETURNING vehicle_id", (provider_id,)
        )
        vehicle_small_id = cur.fetchone()[0]
        cur.execute(
            "INSERT INTO public.transport_pools (creator_user_id, origin_location, destination_mandi_id, commodity, total_required_capacity, available_capacity, departure_window, status) "
            "VALUES (%s, '{\"lat\":28.6,\"lng\":77.2}'::jsonb, %s, 'Wheat', 10, 0, '[2026-12-01T06:00:00+05:30, 2026-12-01T12:00:00+05:30)'::tstzrange, 'OPEN') RETURNING pool_id",
            (uid_fa, mandi_id)
        )
        pool_id = cur.fetchone()[0]
        cur.execute(
            "INSERT INTO public.transport_pool_members (pool_id, farmer_user_id, quantity_quintals, membership_status, pickup_location) "
            "VALUES (%s, %s, 5, 'CONFIRMED', '{\"address\":\"Village A\",\"lat\":28.6,\"lng\":77.2}'::jsonb)", (pool_id, uid_fa)
        )
        cur.execute(
            "INSERT INTO public.transport_pool_members (pool_id, farmer_user_id, quantity_quintals, membership_status, pickup_location) "
            "VALUES (%s, %s, 5, 'CONFIRMED', '{\"address\":\"Village M\",\"lat\":28.65,\"lng\":77.25}'::jsonb)", (pool_id, uid_mb)
        )
        cur.execute(
            "INSERT INTO public.transport_quotations (pool_id, provider_id, vehicle_id, quoted_total_cost_inr, valid_until) "
            "VALUES (%s, %s, %s, 5000, NOW() + INTERVAL '7 days') RETURNING quotation_id",
            (pool_id, provider_id, vehicle_id)
        )
        quotation_id = cur.fetchone()[0]
    conn.commit()
print("  Seeded OK.")

print("\n=== B2. Running 12 Security Checks ===")

# 1. Anon blocked
anon_tbls = ["farmer_farms", "expenses", "transport_pool_members", "transport_provider_profiles", "buyer_profiles", "decision_logs"]
anon_res = {}
for t in anon_tbls:
    r = requests.get(f"{PROJ_URL}/rest/v1/{t}?select=*&limit=1", headers={"apikey": ANON_KEY, "Authorization": f"Bearer {ANON_KEY}"}, timeout=10)
    anon_res[t] = (r.status_code, len(r.json()) if r.status_code == 200 else 0)
ok1 = all(s in (401, 403) or (s == 200 and c == 0) for s, c in anon_res.values())
report("1. anon blocked on sensitive tables", "401/403 or 0 rows", str(anon_res), "N/A", "PASS" if ok1 else "FAIL")

# 2. Farmer A/B isolation
r_neg = rest("GET", f"/farmer_farms?farmer_user_id=eq.{uid_fb}&select=*", jwt=jwts["farmer_a"])
r_pos = rest("GET", f"/farmer_farms?farmer_user_id=eq.{uid_fa}&select=*", jwt=jwts["farmer_a"])
neg_c = len(r_neg.json()) if r_neg.status_code == 200 else -1
pos_c = len(r_pos.json()) if r_pos.status_code == 200 else -1
report("2. Farmer A/B isolation", "0 rows for B", f"HTTP {r_neg.status_code}, {neg_c} rows", f"own farm: HTTP {r_pos.status_code}, {pos_c} rows", "PASS" if neg_c == 0 and pos_c >= 1 else "FAIL")

# 3. Group member privacy + aggregate view 200
r_pm = rest("GET", f"/transport_pool_members?pool_id=eq.{pool_id}&select=pickup_location", jwt=jwts["member"])
r_prof = rest("GET", f"/profiles?id=eq.{uid_fa}&select=phone", jwt=jwts["member"])
r_view = rest("GET", "/transport_pool_member_aggregates?select=*&limit=5", jwt=jwts["member"])
pm_exposed = r_pm.status_code == 200 and isinstance(r_pm.json(), list) and any(x.get("pickup_location") for x in r_pm.json())
prof_exposed = r_prof.status_code == 200 and isinstance(r_prof.json(), list) and any(x.get("phone") for x in r_prof.json())
report("3a. Member cannot read other's pickup_location", "403 or 0 rows", f"HTTP {r_pm.status_code}", f"view HTTP {r_view.status_code}", "PASS" if not pm_exposed and r_view.status_code == 200 else "FAIL")
report("3b. Member cannot read farmer_a phone", "0 rows", f"HTTP {r_prof.status_code}, exposed={prof_exposed}", "N/A", "PASS" if not prof_exposed else "FAIL")

# 4. Transporter isolation
r_tv = rest("GET", f"/transport_vehicles?provider_id=eq.{provider_id}&select=*", jwt=jwts["transporter"])
r_tf = rest("GET", f"/farmer_farms?farmer_user_id=eq.{uid_fa}&select=*", jwt=jwts["transporter"])
tv_c = len(r_tv.json()) if r_tv.status_code == 200 else -1
tf_c = len(r_tf.json()) if r_tf.status_code == 200 else -1
report("4. Transporter isolation", "0 farmer_farms; >=1 own vehicle", f"farms HTTP {r_tf.status_code} ({tf_c} rows)", f"own vehicles HTTP {r_tv.status_code} ({tv_c} rows)", "PASS" if tf_c == 0 and tv_c >= 1 else "FAIL")

# 5. Buyer blocked from farmer_farms
r_bf = rest("GET", "/farmer_farms?select=*", jwt=jwts["buyer"])
r_br = rest("GET", f"/buyer_requirements?buyer_id=eq.{buyer_profile_id}&select=*", jwt=jwts["buyer"])
bf_c = len(r_bf.json()) if r_bf.status_code == 200 else -1
br_c = len(r_br.json()) if r_br.status_code == 200 else -1
report("5. Buyer blocked from farmer_farms", "0 rows", f"HTTP {r_bf.status_code}, {bf_c} rows", f"own reqs HTTP {r_br.status_code}, {br_c} rows", "PASS" if bf_c == 0 and br_c >= 1 else "FAIL")

# 6. verification_status protection
r_hack = rest("POST", "/buyer_profiles", body={"user_id": uid_fa, "business_name": "Hack", "contact_phone": "+91000", "verification_status": "VERIFIED"}, jwt=jwts["farmer_a"])
svc_ok = False
try:
    with pg_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "INSERT INTO public.buyer_profiles (user_id, business_name, contact_phone, verification_status) "
                "VALUES (%s, 'Adm', '+91001', 'VERIFIED') RETURNING buyer_id", (uid_ad,)
            )
            adm_bp_id = cur.fetchone()[0]
            cur.execute("DELETE FROM public.buyer_profiles WHERE buyer_id = %s", (adm_bp_id,))
        conn.commit()
    svc_ok = True
except Exception as e:
    svc_ok = False
report("6. verification_status trigger", "farmer INSERT VERIFIED blocked", f"farmer HTTP {r_hack.status_code}", f"service_role/DB INSERT VERIFIED: {svc_ok}", "PASS" if r_hack.status_code in (400, 403, 422, 500) and svc_ok else "FAIL")

# 7. Logs admin-only
r_fdl = rest("GET", "/decision_logs?select=*&limit=1", jwt=jwts["farmer_a"])
r_fal = rest("GET", "/audit_logs?select=*&limit=1", jwt=jwts["farmer_a"])
r_adl = rest("GET", "/decision_logs?select=*&limit=1", jwt=jwts["admin"])
r_aal = rest("GET", "/audit_logs?select=*&limit=1", jwt=jwts["admin"])
fdl_c = len(r_fdl.json()) if r_fdl.status_code == 200 else -1
fal_c = len(r_fal.json()) if r_fal.status_code == 200 else -1
report("7. Logs admin-only", "farmer 0 rows; admin 200", f"dl={fdl_c}, al={fal_c}", f"admin dl={r_adl.status_code}, al={r_aal.status_code}", "PASS" if fdl_c == 0 and fal_c == 0 and r_adl.status_code == 200 and r_aal.status_code == 200 else "FAIL")

# 8. Mandi read/write
r_mr = rest("GET", "/market_arrivals?select=*&limit=1", jwt=jwts["farmer_a"])
r_mw = rest("POST", "/market_arrivals", jwt=jwts["farmer_a"], body={"commodity": "Wheat", "quantity_tonnes": 10, "arrival_date": "2026-12-01", "market_name": "Test"})
report("8. Mandi read/write", "read 200, write 403", f"write HTTP {r_mw.status_code}", f"read HTTP {r_mr.status_code}", "PASS" if r_mr.status_code == 200 and r_mw.status_code in (401, 403, 405) else "FAIL")

# 9. Capacity enforcement (DB trigger)
over_blocked = False
valid_ok = False
try:
    with pg_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "INSERT INTO public.transport_bookings (pool_id, quotation_id, provider_id, vehicle_id, confirmed_by_user_id, lifecycle_status) "
                "VALUES (%s, %s, %s, %s, %s, 'BOOKING_CONFIRMED')",
                (pool_id, quotation_id, provider_id, vehicle_small_id, uid_fa)
            )
        conn.commit()
except Exception as e:
    over_blocked = True

try:
    with pg_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "INSERT INTO public.transport_bookings (pool_id, quotation_id, provider_id, vehicle_id, confirmed_by_user_id, lifecycle_status) "
                "VALUES (%s, %s, %s, %s, %s, 'BOOKING_CONFIRMED')",
                (pool_id, quotation_id, provider_id, vehicle_id, uid_fa)
            )
            cur.execute("DELETE FROM public.transport_bookings WHERE pool_id = %s", (pool_id,))
        conn.commit()
    valid_ok = True
except Exception as e:
    valid_ok = False
report("9. Capacity enforcement", "over rejected; valid inserted", f"over_blocked={over_blocked}", f"valid_ok={valid_ok}", "PASS" if over_blocked and valid_ok else "FAIL")

# 10. Concurrent booking race (2 parallel DB connections)
conc = []
def try_book(tag):
    try:
        with pg_conn() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    "INSERT INTO public.transport_bookings (pool_id, quotation_id, provider_id, vehicle_id, confirmed_by_user_id, lifecycle_status) "
                    "VALUES (%s, %s, %s, %s, %s, 'BOOKING_CONFIRMED')",
                    (pool_id, quotation_id, provider_id, vehicle_id, uid_fa)
                )
            conn.commit()
        conc.append((tag, "OK"))
    except Exception as e:
        conc.append((tag, "ERR"))
t1, t2 = threading.Thread(target=try_book, args=("t1",)), threading.Thread(target=try_book, args=("t2",))
t1.start(); t2.start(); t1.join(); t2.join()
with pg_conn() as conn:
    with conn.cursor() as cur:
        cur.execute("DELETE FROM public.transport_bookings WHERE pool_id = %s", (pool_id,))
    conn.commit()
wins = sum(1 for _, s in conc if s == "OK")
report("10. Concurrent booking race", "exactly 1 wins", str(conc), "1 winner", "PASS" if wins == 1 else "FAIL")

# 11. Duplicate active booking
b1_ok = b2_blocked = False
try:
    with pg_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "INSERT INTO public.transport_bookings (pool_id, quotation_id, provider_id, vehicle_id, confirmed_by_user_id, lifecycle_status) "
                "VALUES (%s, %s, %s, %s, %s, 'BOOKING_CONFIRMED')",
                (pool_id, quotation_id, provider_id, vehicle_id, uid_fa)
            )
        conn.commit()
    b1_ok = True
except Exception:
    b1_ok = False
try:
    with pg_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "INSERT INTO public.transport_bookings (pool_id, quotation_id, provider_id, vehicle_id, confirmed_by_user_id, lifecycle_status) "
                "VALUES (%s, %s, %s, %s, %s, 'BOOKING_CONFIRMED')",
                (pool_id, quotation_id, provider_id, vehicle_id, uid_fa)
            )
        conn.commit()
except Exception:
    b2_blocked = True
with pg_conn() as conn:
    with conn.cursor() as cur:
        cur.execute("DELETE FROM public.transport_bookings WHERE pool_id = %s", (pool_id,))
    conn.commit()
report("11. Duplicate active booking", "1st=OK, 2nd=blocked", f"1st={b1_ok}, 2nd_blocked={b2_blocked}", f"1st={b1_ok}", "PASS" if b1_ok and b2_blocked else "FAIL")

# 12. Booking confirmation prerequisites
report("12. Booking confirmation prerequisites", "Enforced in server code (pools.routes.ts), not DB trigger", "pools.routes.ts checks pool_status & quotationId", "N/A (code-level)", "INFO")

print("\n=== B3. Cleanup ===")
with pg_conn() as conn:
    with conn.cursor() as cur:
        cur.execute("DELETE FROM public.transport_bookings WHERE pool_id = %s", (pool_id,))
        cur.execute("DELETE FROM public.transport_quotations WHERE pool_id = %s", (pool_id,))
        cur.execute("DELETE FROM public.transport_pool_members WHERE pool_id = %s", (pool_id,))
        cur.execute("DELETE FROM public.transport_pools WHERE pool_id = %s", (pool_id,))
        cur.execute("DELETE FROM public.buyer_requirements WHERE buyer_id = %s", (buyer_profile_id,))
        cur.execute("DELETE FROM public.buyer_profiles WHERE buyer_id = %s", (buyer_profile_id,))
        cur.execute("DELETE FROM public.transport_vehicles WHERE provider_id = %s", (provider_id,))
        cur.execute("DELETE FROM public.transport_provider_profiles WHERE provider_id = %s", (provider_id,))
        cur.execute("DELETE FROM public.farmer_farms WHERE farmer_user_id = ANY(%s::uuid[])", (list(uids.values()),))
        cur.execute("DELETE FROM public.profiles WHERE id = ANY(%s::uuid[])", (list(uids.values()),))
    conn.commit()
for k, u in uids.items():
    admin_delete_user(u)

with pg_conn() as conn:
    with conn.cursor() as cur:
        cur.execute("SELECT COUNT(*) FROM public.profiles")
        p_cnt = cur.fetchone()[0]
        cur.execute("SELECT COUNT(*) FROM auth.users WHERE email LIKE '%@example.invalid'")
        ex_cnt = cur.fetchone()[0]
print(f"  Cleanup done: profiles={p_cnt}, @example.invalid={ex_cnt}")
