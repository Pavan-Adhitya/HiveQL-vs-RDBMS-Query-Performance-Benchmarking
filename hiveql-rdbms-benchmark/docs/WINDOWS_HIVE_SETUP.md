# Windows 10/11 Local Setup Guide (PostgreSQL + WSL2 Hadoop & Apache Hive)

This guide covers running the complete stack locally **without Docker** on Windows 10/11.

## 1. Install PostgreSQL on Windows

1. Download and install PostgreSQL 15+ or 16+ from `https://www.postgresql.org/download/windows/`.
2. Remember the `postgres` superuser password chosen during installation (port `5432`).
3. Put that password in `.env` (`POSTGRES_PASSWORD=your_password`).
4. Initialize the metadata database and tables:
   ```bat
   backend\.venv\Scripts\python.exe scripts\init_postgres.py
   ```

## 2. Install Hadoop HDFS + Apache Hive in WSL2 Ubuntu

Apache Hadoop and HiveServer2 require a POSIX environment. Windows 10/11 supports this natively via **WSL2 Ubuntu**:

1. Open PowerShell as Administrator and install WSL2 Ubuntu:
   ```powershell
   wsl --install -d Ubuntu
   ```
2. Inside the Ubuntu WSL2 terminal, install OpenJDK 8 or 11 and SSH:
   ```bash
   sudo apt update && sudo apt install -y openjdk-11-jdk openssh-server wget
   sudo service ssh start
   ssh-keygen -t rsa -P '' -f ~/.ssh/id_rsa
   cat ~/.ssh/id_rsa.pub >> ~/.ssh/authorized_keys
   chmod 0600 ~/.ssh/authorized_keys
   ```
3. Download and extract **Apache Hadoop 3.3.6** and **Apache Hive 3.1.3** (or Hive 4.0.0) into `/opt/hadoop` and `/opt/hive`, then configure `~/.bashrc`:
   ```bash
   export JAVA_HOME=/usr/lib/jvm/java-11-openjdk-amd64
   export HADOOP_HOME=/opt/hadoop
   export HIVE_HOME=/opt/hive
   export PATH=$PATH:$HADOOP_HOME/bin:$HADOOP_HOME/sbin:$HIVE_HOME/bin
   ```
4. Configure `$HADOOP_HOME/etc/hadoop/core-site.xml` (`fs.defaultFS` = `hdfs://localhost:9000`) and `hdfs-site.xml` (`dfs.replication` = `1`), format NameNode once, and start HDFS + YARN:
   ```bash
   hdfs namenode -format
   start-dfs.sh
   start-yarn.sh
   ```
5. Initialize Hive Metastore and start **HiveServer2** on port `10000`:
   ```bash
   hdfs dfs -mkdir -p /user/hive/warehouse /user/hive/benchmark_data /tmp
   hdfs dfs -chmod g+w /user/hive/warehouse /user/hive/benchmark_data /tmp
   schematool -dbType derby -initSchema
   hiveserver2 --hiveconf hive.server2.authentication=NONE
   ```
6. In the app's **Connections** page (or `.env`):
   - Set **HiveServer2 Host**: `localhost`, **Port**: `10000`, **Auth Mode**: `NONE`
   - Enable **Invoke HDFS via Windows WSL2** (`HIVE_USE_WSL=true`, `WSL_DISTRO=Ubuntu`) so FastAPI automatically calls `wsl -d Ubuntu -- hdfs dfs ...` when uploading CSV datasets from Windows!
