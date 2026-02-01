# CuraVox DevOps & Infrastructure Documentation: The Deployment Bible
**Version 5.0 (Ultimate Production Guide)**

---

## 📚 1. Executive Summary
This document is the **definitive guide** for taking CuraVox from a "Localhost Prototype" to a **Production-Grade Self-Hosted Cloud System**.

It is designed for **System Administrators** and **DevOps Engineers**. It assumes the target infrastructure is a **Linux VPS (Virtual Private Server)** running Ubuntu 22.04 LTS with GPU acceleration.

### **The "Self-Hosted" Philosophy**
To ensure **HIPAA (Health Insurance Portability and Accountability Act)** compliance and data privacy, CuraVox does **not** use public Cloud APIs (like AWS Lambda or OpenAI). We run everything on **Bare Metal** or **Dedicated VM (Virtual Machine)**.

---

## 🏗️ 2. Production Architecture

The stack changes significantly from Development (Windows) to Production (Linux).

```mermaid
graph TD
    INTERNET(("Internet")) -- "HTTPS (443)" --> FIREWALL["UFW Firewall"]
    FIREWALL -- "Allow" --> NGINX["Nginx Reverse Proxy"]
    
    subgraph "Internal Network (Localhost)"
        NGINX -- "Proxy Pass" --> NODE["Node.js API (PM2)"]
        NODE -- "Spawn" --> PYTHON["Python AI Daemon"]
        PYTHON -- "HTTP" --> OLLAMA["Ollama Service"]
    end
    
    subgraph "Data & Compute"
        NODE -- "TCP" --> MONGO["MongoDB Service"]
        OLLAMA -- "CUDA" --> GPU["NVIDIA GPU"]
    end
```

### **Component Roles:**
1.  **Nginx**: The "Doorman". Handles SSL termination (HTTPS), implementation of Rate Limiting, and Gzip compression.
2.  **PM2 (Process Manager 2)**: The "Supervisor". Keeps Node.js alive. If the app crashes, PM2 restarts it in 100ms.
3.  **Systemd**: The "OS Manager". Manages MongoDB and Ollama as background services that start on boot.
4.  **UFW (Uncomplicated Firewall)**: The "Security Guard". Blocks all ports except 443 (HTTPS) and 22 (SSH).

---

## 🛠️ 3. Server Provisioning Guide

### **A. Hardware Requirements**
*   **Metric**: Minimums for `medllama2` (7B) + `qwen3-vl` (8B).
*   **OS**: Ubuntu 22.04 LTS (Jammy Jellyfish).
*   **CPU**: 4 vCPUs (Intel/AMD).
*   **RAM**: 32 GB (16GB for Models, 8GB for OS/Node, 8GB Buffer).
*   **GPU**: NVIDIA T4 (16GB VRAM) or A100 (40GB VRAM) or RTX 3060/4060 (12GB+).
*   **Storage**: 100GB NVMe SSD.

### **B. Base Setup Script (`setup.sh`)**
Run this on a fresh Ubuntu server.
```bash
#!/bin/bash
# 1. Update OS
sudo apt update && sudo apt upgrade -y

# 2. Install Core Tools (Git, Curl, Build Essentials)
sudo apt install -y git curl build-essential python3-pip

# 3. Install Node.js (v20 LTS)
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt install -y nodejs

# 4. Install MongoDB (v7.0)
curl -fsSL https://www.mongodb.org/static/pgp/server-7.0.asc | sudo gpg -o /usr/share/keyrings/mongodb-server-7.0.gpg --dearmor
echo "deb [ arch=amd64,arm64 signed-by=/usr/share/keyrings/mongodb-server-7.0.gpg ] https://repo.mongodb.org/apt/ubuntu jammy/mongodb-org/7.0 multiverse" | sudo tee /etc/apt/sources.list.d/mongodb-org-7.0.list
sudo apt update
sudo apt install -y mongodb-org
sudo systemctl start mongod
sudo systemctl enable mongod

# 5. Install Nginx
sudo apt install -y nginx
```

---

## 🤖 4. AI Engine Deployment (Ollama)

Detailed steps to set up the "Brain".

1.  **Install GPU Drivers**:
    ```bash
    sudo apt install -y ubuntu-drivers-common
    sudo ubuntu-drivers autoinstall
    nvidia-smi  # VERIFY DRIVER INSTALLATION
    ```

2.  **Install Ollama**:
    ```bash
    curl -fsSL https://ollama.com/install.sh | sh
    ```

3.  **Pull Models**:
    ```bash
    ollama pull medllama2
    ollama pull qwen:7b-chat-v1.5-q5_K_M  # Or appropriate vision model tag
    ```

4.  **Expose to Localhost Only**:
    Edit `/etc/systemd/system/ollama.service`:
    ```ini
    [Service]
    Environment="OLLAMA_HOST=127.0.0.1:11434"
    Environment="OLLAMA_ORIGINS=http://localhost:*"
    ```
    *Why?* Prevents hackers from using your GPU to mine crypto via port 11434.

---

## 🚀 5. Application Deployment (CI/CD)

### **A. Folder Structure**
We deploy to `/var/www/curavox`.
```
/var/www/curavox/
├── backend_api/       # Node.js
├── frontend_app/      # React Build (dist/)
├── ai_ml_engine/      # Python Scripts
└── .env               # Production Secrets
```

### **B. PM2 Configuration (`ecosystem.config.js`)**
Create this file in root to manage processes.
```javascript
module.exports = {
  apps: [{
    name: "curavox-api",
    script: "./backend_api/server.js",
    instances: "max",     // Use all CPU threads
    exec_mode: "cluster", // Zero-downtime reloads
    env: {
      NODE_ENV: "production",
      PORT: 5000
    }
  }]
}
```
**Start Command**: `pm2 start ecosystem.config.js --env production`

---

## 🛡️ 6. Security Hardening Strategy

### **A. Nginx Reverse Proxy Config**
File: `/etc/nginx/sites-available/curavox`
```nginx
server {
    listen 80;
    server_name api.curavox.com;

    # 1. Frontend Serving
    location / {
        root /var/www/curavox/frontend_app/dist;
        try_files $uri $uri/ /index.html;
    }

    # 2. Backend Proxy
    location /api {
        proxy_pass http://localhost:5000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        
        # Rate Limiting (Prevent DDoS)
        limit_req zone=api_limit burst=20 nodelay;
    }
}
```

### **B. Firewall (UFW)**
Block everything, allow only what is needed.
```bash
sudo ufw default deny incoming
sudo ufw default allow outgoing
sudo ufw allow ssh     # Port 22
sudo ufw allow http    # Port 80
sudo ufw allow https   # Port 443
sudo ufw enable
```

### **C. SSL Certificates (Let's Encrypt)**
Never ship HTTP. Always HTTPS.
```bash
sudo apt install certbot python3-certbot-nginx
sudo certbot --nginx -d api.curavox.com
```

---

## 📈 7. Monitoring & Maintenance

### **PM2 Monitor**
Run `pm2 monit` in the terminal to see:
*   Real-time CPU Usage per Core.
*   Memory Consumption.
*   API Response Logs.

### **Log Rotation**
Logs grow forever. We use `logrotate` to zip old logs.
Configs in `/etc/logrotate.d/pm2`:
```text
/root/.pm2/logs/*.log {
    rotate 12
    weekly
    compress
    missingok
}
```

---

## 📖 8. Glossary of DevOps Terms

| Acronym | Full Form | Meaning in CuraVox Deployment |
| :--- | :--- | :--- |
| **CI/CD** | Continuous Integration / Continuous Deployment | The pipeline (GitHub Actions) that automatically tests code and pushes it to the server. |
| **CUDA** | Compute Unified Device Architecture | The NVIDIA software layer that allows Python to talk to the GPU Hardware. |
| **DNS** | Domain Name System | The phonebook of the internet. Translates `api.curavox.com` to the server's IP address. |
| **HMR** | Hot Module Replacement | A dev-only feature. In production, this is disabled; we use static builds. |
| **HTTPS** | HyperText Transfer Protocol Secure | The encrypted version of HTTP, secured by SSL/TLS certificates. |
| **IP** | Internet Protocol | The unique address (e.g., `192.168.1.50`) of the server. |
| **LTS** | Long Term Support | An OS version (Ubuntu 22.04) guaranteed to get security updates for 5 years. |
| **NVMe** | Non-Volatile Memory express | A super-fast type of SSD storage, essential for loading large AI models quickly. |
| **PM2** | Process Manager 2 | The tool that keeps the Node.js backend running in the background forever. |
| **SaaS** | Software as a Service | Using external APIs like OpenAI. We DO NOT use this; we are "Self-Hosted". |
| **SSH** | Secure Shell | The encrypted protocol used to log in to the remote Linux server terminal. |
| **SSL** | Secure Sockets Layer | The technology that adds the "Lock Icon" to the browser bar. |
| **TLS** | Transport Layer Security | The modern successor to SSL. |
| **UFW** | Uncomplicated Firewall | The Ubuntu tool used to block hackers from scanning open ports. |
| **VM** | Virtual Machine | A "slice" of a physical server that acts like a standalone computer (VPS). |
| **VPS** | Virtual Private Server | The cloud computer (e.g., AWS EC2) where we host the app. |

---

*Documentation Generated by CuraVox Engineering Team | 2026-02-01*
