# Install STI K on a server · ติดตั้ง STI K บนเซิร์ฟเวอร์

**What you get · ภาพรวม:** one Rocky Linux machine with Docker, and on it two containers.
เครื่อง Rocky Linux หนึ่งเครื่องที่มี Docker และคอนเทนเนอร์สองตัว

| Container | Holds · หน้าที่ | Reachable from · เข้าถึงได้จาก |
|---|---|---|
| `sti-k-app` | The app: Node.js 24 · ตัวแอป | The network, port 80 or 443 · เครือข่าย |
| `sti-k-db` | MySQL 8.4.13, data in the volume `sti-k-db-data` · ฐานข้อมูล | Only the app · เฉพาะแอป |

If STI’s own MySQL 8.4 server is used instead, only `sti-k-app` runs here (option B).
หากใช้เซิร์ฟเวอร์ MySQL 8.4 ของ STI จะมีเฉพาะ `sti-k-app` บนเครื่องนี้ (ทางเลือก B)

**Needs · ความต้องการ:** Rocky Linux 9, 64-bit Intel/AMD, 2 processors, 4 GB memory, 20 GB free disk, `sudo`, and internet
access during installation (Docker Hub, npm). The app itself needs no internet.

> This repository can be read by others. **Never commit** server addresses, passwords, certificates, backups or real KPI data.
> ห้าม commit ที่อยู่เซิร์ฟเวอร์ รหัสผ่าน ใบรับรอง ไฟล์สำรอง หรือข้อมูล KPI จริง

## 1. Docker (once) · ติดตั้ง Docker (ครั้งเดียว)

```bash
sudo dnf -y install dnf-plugins-core git
sudo dnf config-manager --add-repo https://download.docker.com/linux/rhel/docker-ce.repo
sudo dnf -y install docker-ce docker-ce-cli containerd.io docker-compose-plugin
sudo systemctl enable --now docker
```

## 2. Get the code · ดาวน์โหลด

```bash
git clone https://github.com/STI-TH-Group/STI-KPIapp.git
cd STI-KPIapp
```

## 3. Install · ติดตั้ง

**A. Database in a container on this machine · ฐานข้อมูลในคอนเทนเนอร์**

```bash
sudo sh deploy/install.sh --with-db
```

Passwords are made by the script. Nothing has to be filled in. · สคริปต์สร้างรหัสผ่านให้เอง ไม่ต้องกรอก

**B. Database on an existing MySQL 8.4 server · ใช้เซิร์ฟเวอร์ MySQL ที่มีอยู่**

1. The DBA copies `deploy/database.sql`, replaces the three `CHANGE_ME` passwords and runs it. It makes the database `sti_k` and three logins, and touches nothing else.
2. `sudo sh deploy/install.sh --external` writes the settings files and stops.
3. Fill in `DB_HOST`, `DB_PORT` and the password in `app.env`, `migrate.env` and `backup.env` in `/opt/sti-kpi`.
4. `sudo sh deploy/install.sh`

The names start with `sti_k`, not `sti_kpi`: another KPI program at STI already uses that name.

**Port:** add `--port 8081` when port 80 is taken.

## 4. HTTPS

Passwords must not cross the network in the clear, so set up one of these before people use the app.
ต้องตั้งค่า HTTPS ก่อนเปิดให้ใช้งานจริง

- **The app itself:** install with `--https`. The script asks for `/opt/sti-kpi/tls/cert.pem` and `key.pem`; put them there and run it again. Port 80 then sends people to port 443.
- **Behind an existing HTTPS proxy:** set `COOKIE_SECURE=true` and `TRUST_PROXY=true` in `app.env`, then `cd /opt/sti-kpi && sudo docker compose up -d app`.

A changed setting works after `sudo docker compose up -d app`; a new certificate after `sudo docker compose restart app`.

## 5. First administrator · ผู้ดูแลระบบคนแรก

```bash
cd /opt/sti-kpi
sudo docker compose exec app node scripts/create-admin.js admin "Administrator"
```

It prints a temporary password once. Sign in and choose a new one. Then add users, teams’ members and approver groups in the app.
An administrator has no KPI rights of their own. · แสดงรหัสผ่านชั่วคราวครั้งเดียว เข้าสู่ระบบแล้วตั้งรหัสใหม่

## 6. KPI data · ข้อมูล KPI

A new installation has STI’s teams but no KPIs. The real KPIs, JDs and lists are in a file that is **not in Git**; the KPI project team hands it over.
Copy it to the server, load it, and delete the copy:

```bash
cd /opt/sti-kpi
sudo docker compose exec -T app node scripts/import-library.js /dev/stdin --check < library.json   # only reports
sudo docker compose exec -T app node scripts/import-library.js /dev/stdin < library.json
```

## 7. Upgrade · อัปเกรด

```bash
cd STI-KPIapp && git pull && sudo sh deploy/install.sh
```

It makes a backup, builds the new version, updates the tables and switches. If the new version isn’t healthy it goes back to the old one.
People can’t use the app for a few seconds. · สำรองข้อมูลก่อน และกลับไปใช้ฉบับเดิมเองหากฉบับใหม่ไม่ทำงาน

## 8. Backup and restore · สำรองและกู้คืน

- Every night at 01:30, kept 30 days, in `/opt/sti-kpi/backups`. By hand: `sudo sh /opt/sti-kpi/backup.sh`
- **Copy them to another machine as well.** They are on the same disk as the database. · ต้องคัดลอกไปเก็บเครื่องอื่นด้วย
- Restore: `sudo sh /opt/sti-kpi/restore.sh /opt/sti-kpi/backups/<file>.sql.gz`. It makes a backup of the current data first and asks you to type `RESTORE`.
- Keep a copy of the settings (`*.env` and `.env` in `/opt/sti-kpi`) in STI’s password store.

## 9. Check and find problems · ตรวจสอบ

| To see | Command, in `/opt/sti-kpi` |
|---|---|
| Is it running? | `sudo docker compose ps` · `curl http://localhost/api/health` |
| Messages of the app | `sudo docker compose logs --tail 50 app` |
| Messages of the database | `sudo docker logs --tail 50 sti-k-db` |
| Stop, start | `sudo docker compose stop` · `sudo docker compose up -d` |

**Never** run `docker compose down -v` or remove the volume `sti-k-db-data`: that deletes the database.
ห้ามใช้ `docker compose down -v` เพราะจะลบฐานข้อมูล

Both containers start again by themselves after a restart of the machine.
