# Cybersecurity_Incident_Tracking_System_Final

## Run in VS Code (Windows)
1. Extract the ZIP file.
2. In VS Code, choose **File → Open Folder** and select `Cybersecurity_Incident_Tracking_System_Final`.
3. Open **Terminal → New Terminal**.
4. Run these commands one at a time:

```powershell
py -m venv venv
.\venv\Scripts\Activate.ps1
pip install -r requirements.txt
python app.py
```

If PowerShell refuses virtual-environment activation, run:
```powershell
venv\Scripts\python.exe -m pip install -r requirements.txt
venv\Scripts\python.exe app.py
```

5. Open http://127.0.0.1:5000

## Demo logins
- Admin: `admin` / `admin123`
- Analyst: `analyst1` / `analyst123`
- Analyst 2: `analyst2` / `analyst123`
- Reporter: `reporter` / `reporter123`

## Included in one website
- Dashboard
- Admin geofencing map
- Admin device and login activity logs
- Incident reporting, assignment and status updates
- Admin audit trail

## Tracking notes
- IP is the address seen by Flask. When you run on your own PC, it will normally be `127.0.0.1` (localhost), not your public IP.
- Device and browser names are best-effort estimates from the browser User-Agent, not unique hardware identifiers.
- GPS is recorded only after the signed-in user allows browser location permission. Laptop location can be approximate.
- A login first appears as `Location pending`. After GPS permission, the dashboard sends coordinates and the geofence status is updated.
- If a reporter is outside the saved boundary, the demo creates a High severity incident.
- The starting map centre near KLE Tech / Vidyanagar is approximate. Confirm the centre on the map before saving.
- Map tiles use Leaflet and OpenStreetMap and need internet access.
- This demo does not perform IP-to-city lookup. It does not claim a precise city from an IP address.

## Demo-only security warning
This is an educational local demo, not production-ready. Do not expose it to the public internet. Before real deployment, add HTTPS, CSRF protection, rate limiting, secure secret management, stronger account management and appropriate consent/privacy controls. Change demo passwords and `SECRET_KEY`.
