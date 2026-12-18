from flask import Flask, render_template, request, redirect, url_for, session, flash, jsonify
import sqlite3, os, math
from datetime import datetime
from functools import wraps
from werkzeug.security import generate_password_hash, check_password_hash

ROOT = os.path.abspath(os.path.dirname(__file__))
DB_PATH = os.path.join(ROOT, "securewatch.db")
app = Flask(__name__)
app.secret_key = os.environ.get("SECRET_KEY", "replace-this-demo-secret-key")
app.config["SESSION_COOKIE_HTTPONLY"] = True
app.config["SESSION_COOKIE_SAMESITE"] = "Lax"

def connect():
    c = sqlite3.connect(DB_PATH)
    c.row_factory = sqlite3.Row
    return c

def stamp():
    return datetime.now().strftime("%Y-%m-%d %H:%M:%S")

def audit(user, action, details=""):
    with connect() as c:
        c.execute("INSERT INTO audit_logs(username,action,details,created_at) VALUES(?,?,?,?)",
                  (user, action, details, stamp()))

def init_db():
    with connect() as c:
        c.executescript("""
        CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY, username TEXT UNIQUE, password_hash TEXT, role TEXT);
        CREATE TABLE IF NOT EXISTS login_logs(
          id INTEGER PRIMARY KEY, username TEXT, role TEXT, ip_address TEXT, device_name TEXT,
          browser TEXT, user_agent TEXT, login_time TEXT, latitude REAL, longitude REAL,
          location_label TEXT, geo_status TEXT DEFAULT 'Location pending');
        CREATE TABLE IF NOT EXISTS geofence(id INTEGER PRIMARY KEY CHECK(id=1), name TEXT,
          latitude REAL, longitude REAL, radius_m REAL, updated_at TEXT);
        CREATE TABLE IF NOT EXISTS incidents(id INTEGER PRIMARY KEY, title TEXT, description TEXT,
          severity TEXT, status TEXT DEFAULT 'Open', reported_by TEXT, assigned_to TEXT, created_at TEXT);
        CREATE TABLE IF NOT EXISTS audit_logs(id INTEGER PRIMARY KEY, username TEXT, action TEXT, details TEXT, created_at TEXT);
        """)
        for u,p,r in [("admin","admin123","admin"),("analyst1","analyst123","analyst"),
                      ("analyst2","analyst123","analyst"),("reporter","reporter123","reporter")]:
            if not c.execute("SELECT id FROM users WHERE username=?", (u,)).fetchone():
                c.execute("INSERT INTO users(username,password_hash,role) VALUES(?,?,?)",
                          (u, generate_password_hash(p), r))

def logged_in():
    return bool(session.get("username"))

def login_required(fn):
    @wraps(fn)
    def inner(*a, **kw):
        if not logged_in(): return redirect(url_for("login"))
        return fn(*a, **kw)
    return inner

def roles_required(*roles):
    def deco(fn):
        @wraps(fn)
        def inner(*a, **kw):
            if not logged_in(): return redirect(url_for("login"))
            if session.get("role") not in roles:
                flash("You do not have permission to open that page.", "error")
                return redirect(url_for("dashboard"))
            return fn(*a, **kw)
        return inner
    return deco

def device_info(ua):
    s=(ua or "").lower()
    if "ipad" in s or "tablet" in s: device="Tablet"
    elif "android" in s or "iphone" in s or "mobile" in s: device="Mobile"
    elif "windows" in s: device="Windows PC"
    elif "macintosh" in s or "mac os" in s: device="Mac"
    elif "linux" in s: device="Linux PC"
    else: device="Unknown device"
    if "edg/" in s: browser="Microsoft Edge"
    elif "chrome/" in s: browser="Google Chrome"
    elif "firefox/" in s: browser="Mozilla Firefox"
    elif "safari/" in s: browser="Safari"
    else: browser="Unknown browser"
    return device,browser

def distance_m(a,b,c,d):
    rad=6371000
    p1,p2=math.radians(a),math.radians(c)
    dp=math.radians(c-a); dl=math.radians(d-b)
    h=math.sin(dp/2)**2+math.cos(p1)*math.cos(p2)*math.sin(dl/2)**2
    return 2*rad*math.atan2(math.sqrt(h),math.sqrt(1-h))

def fence_result(lat,lon):
    with connect() as c: f=c.execute("SELECT * FROM geofence WHERE id=1").fetchone()
    if not f: return "Boundary not configured"
    return "Inside allowed boundary" if distance_m(lat,lon,f["latitude"],f["longitude"]) <= f["radius_m"] else "Outside allowed boundary"

@app.route("/")
def index(): return redirect(url_for("dashboard") if logged_in() else url_for("login"))

@app.route("/login", methods=["GET","POST"])
def login():
    if request.method=="POST":
        u=request.form.get("username","").strip(); p=request.form.get("password","")
        with connect() as c:
            user=c.execute("SELECT * FROM users WHERE username=?", (u,)).fetchone()
            if user and check_password_hash(user["password_hash"],p):
                session.clear(); session["username"]=u; session["role"]=user["role"]
                ua=request.headers.get("User-Agent",""); dev,browser=device_info(ua)
                cur=c.execute("""INSERT INTO login_logs(username,role,ip_address,device_name,browser,user_agent,login_time)
                                 VALUES(?,?,?,?,?,?,?)""",
                              (u,user["role"],request.remote_addr or "Unknown",dev,browser,ua,stamp()))
                session["login_log_id"]=cur.lastrowid
                c.execute("INSERT INTO audit_logs(username,action,details,created_at) VALUES(?,?,?,?)",
                          (u,"Login",f"{dev} / {browser}; IP {request.remote_addr or 'Unknown'}",stamp()))
                flash("Signed in successfully.", "success")
                return redirect(url_for("dashboard"))
        flash("Incorrect username or password.", "error")
    return render_template("login.html")

@app.route("/logout")
@login_required
def logout():
    audit(session["username"],"Logout","User signed out")
    session.clear()
    return redirect(url_for("login"))

@app.route("/dashboard")
@login_required
def dashboard():
    with connect() as c:
        counts={"incidents":c.execute("SELECT COUNT(*) FROM incidents").fetchone()[0],
                "open":c.execute("SELECT COUNT(*) FROM incidents WHERE status!='Resolved'").fetchone()[0],
                "logins":c.execute("SELECT COUNT(*) FROM login_logs").fetchone()[0],
                "alerts":c.execute("SELECT COUNT(*) FROM login_logs WHERE geo_status='Outside allowed boundary'").fetchone()[0]}
        recent=c.execute("SELECT * FROM incidents ORDER BY id DESC LIMIT 5").fetchall()
    return render_template("dashboard.html", counts=counts, recent=recent)

@app.route("/api/location", methods=["POST"])
@login_required
def save_location():
    data=request.get_json(silent=True) or {}
    try: lat=float(data["latitude"]); lon=float(data["longitude"])
    except (KeyError,TypeError,ValueError): return jsonify(ok=False,message="Invalid coordinates"),400
    result=fence_result(lat,lon); label=str(data.get("location_label","Browser GPS"))[:120]
    with connect() as c:
        if session.get("login_log_id"):
            c.execute("UPDATE login_logs SET latitude=?,longitude=?,location_label=?,geo_status=? WHERE id=?",
                      (lat,lon,label,result,session["login_log_id"]))
        if result=="Outside allowed boundary" and session.get("role")=="reporter":
            c.execute("""INSERT INTO incidents(title,description,severity,status,reported_by,created_at)
                         VALUES(?,?,?,?,?,?)""",
                      ("Login outside allowed geographical boundary",
                       f"Browser coordinates: {lat:.6f}, {lon:.6f}.", "High","Open",session["username"],stamp()))
            c.execute("INSERT INTO audit_logs(username,action,details,created_at) VALUES(?,?,?,?)",
                      (session["username"],"Geofence alert",f"Outside boundary at {lat:.6f}, {lon:.6f}",stamp()))
    return jsonify(ok=True,message=result)

@app.route("/geofence")
@roles_required("admin")
def geofence():
    with connect() as c: f=c.execute("SELECT * FROM geofence WHERE id=1").fetchone()
    return render_template("geofence.html", fence=f)

@app.route("/api/geofence", methods=["POST"])
@roles_required("admin")
def save_fence():
    d=request.get_json(silent=True) or {}
    try:
        name=str(d.get("name","Allowed Zone"))[:100]; lat=float(d["latitude"]); lon=float(d["longitude"]); radius=float(d["radius_m"])
        if not(-90<=lat<=90 and -180<=lon<=180 and 50<=radius<=50000): raise ValueError()
    except (KeyError,TypeError,ValueError): return jsonify(ok=False,message="Check coordinates and radius (50–50000 m)."),400
    with connect() as c:
        c.execute("""INSERT INTO geofence(id,name,latitude,longitude,radius_m,updated_at) VALUES(1,?,?,?,?,?)
                     ON CONFLICT(id) DO UPDATE SET name=excluded.name,latitude=excluded.latitude,
                     longitude=excluded.longitude,radius_m=excluded.radius_m,updated_at=excluded.updated_at""",
                  (name,lat,lon,radius,stamp()))
        c.execute("INSERT INTO audit_logs(username,action,details,created_at) VALUES(?,?,?,?)",
                  (session["username"],"Geofence updated",f"{name}; {lat}, {lon}; radius {radius} m",stamp()))
    return jsonify(ok=True,message="Allowed boundary saved.")

@app.route("/logs")
@roles_required("admin")
def logs():
    with connect() as c: rows=c.execute("SELECT * FROM login_logs ORDER BY id DESC LIMIT 500").fetchall()
    return render_template("logs.html", rows=rows)

@app.route("/incidents", methods=["GET","POST"])
@login_required
def incidents():
    if request.method=="POST":
        title=request.form.get("title","").strip()
        if title:
            with connect() as c:
                c.execute("""INSERT INTO incidents(title,description,severity,status,reported_by,created_at)
                             VALUES(?,?,?,?,?,?)""",
                          (title,request.form.get("description",""),request.form.get("severity","Medium"),
                           "Open",session["username"],stamp()))
            audit(session["username"],"Incident created",title)
            flash("Incident submitted.", "success")
        return redirect(url_for("incidents"))
    with connect() as c:
        if session["role"]=="reporter":
            rows=c.execute("SELECT * FROM incidents WHERE reported_by=? ORDER BY id DESC",(session["username"],)).fetchall()
        else: rows=c.execute("SELECT * FROM incidents ORDER BY id DESC").fetchall()
        analysts=c.execute("SELECT username FROM users WHERE role='analyst'").fetchall()
    return render_template("incidents.html", rows=rows, analysts=analysts)

@app.route("/incidents/<int:iid>/update", methods=["POST"])
@roles_required("admin","analyst")
def update_incident(iid):
    status=request.form.get("status","Open")
    if status not in ("Open","Investigating","Resolved"): status="Open"
    with connect() as c:
        if session["role"]=="admin":
            c.execute("UPDATE incidents SET status=?,assigned_to=? WHERE id=?",
                      (status,request.form.get("assigned_to") or None,iid))
        else: c.execute("UPDATE incidents SET status=? WHERE id=?",(status,iid))
    audit(session["username"],"Incident updated",f"#{iid}: {status}")
    flash("Incident updated.","success")
    return redirect(url_for("incidents"))

@app.route("/audit")
@roles_required("admin")
def audit_page():
    with connect() as c: rows=c.execute("SELECT * FROM audit_logs ORDER BY id DESC LIMIT 500").fetchall()
    return render_template("audit.html", rows=rows)

if __name__=="__main__":
    init_db()
    app.run(host="127.0.0.1",port=5000,debug=True)
