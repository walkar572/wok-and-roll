# Wok & Roll on AWS, step by step

This guide puts the whole app on AWS with the scheme of the course:

```text
guest ──► EC2 server (Docker)                       RDS (PostgreSQL 16)
          ├─ Caddy: the website, HTTPS, /api ──► API ──► the database
          └─ the API reads its passwords from Secrets Manager with the IAM role of the server
```

- **EC2** runs the website and the API in Docker ([`docker-compose.aws.yml`](../docker-compose.aws.yml)).
- **RDS** keeps the database, outside the server.
- **Secrets Manager** keeps the passwords. The server reads them with its **IAM role**, so no
  password is written to a file. [`deploy/aws.sh`](aws.sh) does the work on the server.

Time: about 45 minutes the first time. You need an AWS account and a browser; everything on the
server is done in a browser window (EC2 Instance Connect), no SSH program is needed.

**Cost.** An EC2 `t3.small` and an RDS `db.t4g.micro` together cost roughly 1 USD a day while they
run (check your region in the [AWS Pricing Calculator](https://calculator.aws/)). Set a budget
alarm first: **Billing and Cost Management → Budgets → Create budget → Monthly cost budget**.
At the end, delete what you made (section 10).

---

## 1. Choose one region

At the top right of the AWS console choose a region near your guests, for example
**Europe (Frankfurt) eu-central-1**, and make **everything** below in this one region.

## 2. Two security groups (firewalls)

**EC2 → Security Groups → Create security group**

1. Name `wok-web`. Inbound rules:
   - SSH, port 22, source **Custom**: type `instance-connect` and choose the prefix list
     `com.amazonaws.<your region>.ec2-instance-connect`. This lets the browser terminal of step 7
     in (it connects from AWS, not from your computer). If you also use SSH from your computer,
     add one more SSH rule with source **My IP**.
   - HTTP, port 80, source **Anywhere-IPv4**
   - HTTPS, port 443, source **Anywhere-IPv4**
2. Name `wok-db`. Inbound rule:
   - PostgreSQL, port 5432, source **Custom → the group `wok-web`** (not an IP address)

Only the website ports are open to the internet. The API (8080) and the database are not.

## 3. The database (RDS)

**RDS → Create database**

1. **Standard create**, engine **PostgreSQL**, version **16** (any 16.x).
2. Template **Free tier** (or **Dev/Test**).
3. DB instance identifier `wok-and-roll-db`. Master username **`wokroll`**.
   Credentials management **Self managed**, type a strong password and **save it** for step 4.
4. Instance class **db.t4g.micro**, storage **20 GB gp3**, storage autoscaling off.
5. Connectivity: **Don't connect to an EC2 compute resource**, the default VPC,
   **Public access: No**, existing VPC security group **`wok-db`** (remove `default`).
6. **Additional configuration → Initial database name: `wokroll`**. This is easy to miss:
   without it the API finds no database.
7. **Create database** and wait about 10 minutes until the status is **Available**.
8. Open the database and copy the **Endpoint**, like
   `wok-and-roll-db.abc123xyz.eu-central-1.rds.amazonaws.com`.

## 4. The secret (Secrets Manager)

**Secrets Manager → Store a new secret → Other type of secret**, key/value pairs:

| Key | Value |
|---|---|
| `DB_HOST` | the Endpoint of step 3 |
| `DB_PASSWORD` | the master password of step 3 |
| `JWT_SECRET` | a long random text: in Git Bash `openssl rand -base64 48` |
| `GEMINI_API_KEY` | optional: turns on Panko's AI chat (or `ANTHROPIC_API_KEY`) |
| `SITE_ADDRESS` | optional, for HTTPS: add it in step 9 |

Next. Secret name: **`wok-and-roll/prod`**. No rotation. **Store**.

Other optional keys (the same names as in `.env`, see the main README, "Optional settings"):
`ASSISTANT_DAILY_LIMIT`, `REAL_PRICES`, `DB_USERNAME`, `DB_NAME`, `DB_PORT`.

## 5. The role of the server (IAM)

**IAM → Roles → Create role**

1. Trusted entity **AWS service**, use case **EC2**. Next.
2. Add no policy here. Next. Role name **`wok-and-roll-ec2`**. **Create role**.
3. Open the role → **Add permissions → Create inline policy → JSON**, paste the content of
   [`deploy/aws-iam-policy.json`](aws-iam-policy.json) (read this one secret, nothing else),
   name it `read-wok-and-roll-secret`, **Create policy**.

## 6. The server (EC2)

**EC2 → Launch instance**

1. Name `wok-and-roll`. Image **Ubuntu Server 24.04 LTS** (64-bit x86).
2. Instance type **t3.small** (2 GB). A `t3.micro` (1 GB) works too, but the first build is slow.
3. Key pair: **Create new key pair** (keep the `.pem` file), or none if you only use the browser.
4. Network settings → **Select existing security group → `wok-web`**.
5. Storage **20 GB** gp3.
6. **Advanced details → IAM instance profile → `wok-and-roll-ec2`**.
7. **Launch instance**.

Optional but useful: **EC2 → Elastic IPs → Allocate → Associate** with the server. Then the
address stays the same after a stop and a start (needed for the HTTPS address of step 9).

## 7. Start the app

Open the server → **Connect → EC2 Instance Connect → Connect**. In the browser terminal:

```bash
git clone https://github.com/walkar572/wok-and-roll.git
cd wok-and-roll
./deploy/aws.sh setup
exit
```

Connect again (the new Docker group needs a new login), then:

```bash
cd wok-and-roll
./deploy/aws.sh start
```

The first start builds the API and the website (5–10 minutes) and creates the tables on RDS
with the menu, the cafés and the sales history. At the end it prints the address, like
`http://3.120.45.67`. Open it in the browser.

## 8. Give the demo accounts new passwords

The demo passwords are in the README, so anyone could log in as admin. On the server:

```bash
./deploy/aws.sh passwords
```

It asks for one new password for `admin`, `staff` and `viewer` (the `customer` account keeps its
demo password).

## 9. HTTPS (recommended)

A free host name for the IP of the server: `sslip.io` turns `3-120-45-67.sslip.io` into
`3.120.45.67`. Caddy then gets a free certificate by itself.

1. Secrets Manager → `wok-and-roll/prod` → **Retrieve secret value → Edit** → add
   `SITE_ADDRESS` = the IP with dashes + `.sslip.io`, for example `3-120-45-67.sslip.io`. Save.
2. On the server: `./deploy/aws.sh start`.
3. Open `https://3-120-45-67.sslip.io`. The QR code in the footer of the site now leads there too.

Use the Elastic IP of step 6: if the IP changes, the host name has to change too. With your own
domain, point it to the IP and use it as `SITE_ADDRESS`.

## 10. Everyday commands

| Command (on the server, in `wok-and-roll`) | What it does |
|---|---|
| `./deploy/aws.sh status` | the containers and a check of the API |
| `./deploy/aws.sh logs` | the log of the API (`logs web` for Caddy); Ctrl+C to leave |
| `./deploy/aws.sh update` | takes the newest code (`git pull`) and starts it |
| `./deploy/aws.sh start` | starts again after a change of the secret |
| `./deploy/aws.sh stop` | stops the website and the API; the database stays |
| `./deploy/aws.sh reset-db` | empties the database (asks first); the next `start` fills it again |

**To save money** stop the EC2 server and the RDS database when nobody needs the site
(**Instance state → Stop**, **Actions → Stop temporarily**). A stopped RDS database starts again
by itself after 7 days. **At the end** delete the EC2 server, the RDS database (no final snapshot),
the Elastic IP and the secret.

## 11. Something went wrong?

| What you see | What to do |
|---|---|
| `cannot read the secret ...` | The role of step 5 is not attached to the server (**Actions → Security → Modify IAM role**), or the secret is in another region or has another name. |
| `the API did not answer in 3 minutes` | `./deploy/aws.sh logs`. A `Connection refused`/timeout to the database: the group `wok-db` must allow 5432 from `wok-web`. `database "wokroll" does not exist`: step 3.6 was missed; make the database or set `DB_NAME`. |
| `the database was made by another version of the app` | The database has tables of an older version of this repository. For a demo database: `./deploy/aws.sh reset-db`, then `./deploy/aws.sh start`. |
| The build stops or the server hangs | Too little memory: `t3.small`, or run `./deploy/aws.sh setup` again (it adds 2 GB of swap). |
| The site does not open | Port 80/443 in `wok-web`, and the address `http://` (not `https://`) until step 9. |
| Panko says his AI side is resting | No `GEMINI_API_KEY`/`ANTHROPIC_API_KEY` in the secret, or the 300 questions of the day are used up. |

The API is never open to the internet directly: only Caddy talks to it, inside Docker, and the
API takes the visitor's IP only from Caddy, so the login lock and Panko's limits count each guest.
