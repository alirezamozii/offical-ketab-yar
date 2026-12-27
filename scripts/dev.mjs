import { spawn, execSync } from 'node:child_process'
import os from 'node:os'

import path from 'node:path'
import fs from 'node:fs'

// Ensure Docker binary path is included on Windows
if (os.platform() === 'win32') {
  const localAppData = process.env.LOCALAPPDATA || (process.env.USERPROFILE ? path.join(process.env.USERPROFILE, 'AppData', 'Local') : '')
  const candidatePaths = [
    'D:\\Programs\\Docker\\Docker\\resources\\bin',
    'C:\\Program Files\\Docker\\Docker\\resources\\bin',
    path.join(localAppData, 'Programs', 'DockerDesktop', 'resources', 'bin'),
    path.join(localAppData, 'Programs', 'Docker', 'resources', 'bin'),
    'C:\\Program Files\\Docker\\resources\\bin',
  ]

  for (const p of candidatePaths) {
    if (p && fs.existsSync(p) && !process.env.PATH?.includes(p)) {
      process.env.PATH = `${p};${process.env.PATH || ''}`
    }
  }

  // If docker is installed but not running, try launching Docker Desktop
  const dockerDesktopCandidates = [
    'D:\\Programs\\Docker\\Docker\\Docker Desktop.exe',
    path.join(localAppData, 'Programs', 'DockerDesktop', 'Docker Desktop.exe'),
    path.join(localAppData, 'Programs', 'Docker', 'Docker Desktop.exe'),
    'C:\\Program Files\\Docker\\Docker\\Docker Desktop.exe',
  ]

  const dockerExeExists = candidatePaths.some((p) => fs.existsSync(path.join(p, 'docker.exe')))
  if (dockerExeExists) {
    try {
      execSync('docker info', { stdio: 'ignore' })
    } catch {
      for (const exe of dockerDesktopCandidates) {
        if (fs.existsSync(exe)) {
          console.log('⏳ Starting Docker Desktop...')
          spawn(exe, [], { detached: true, stdio: 'ignore' }).unref()
          // Wait briefly for daemon startup
          for (let i = 0; i < 20; i++) {
            try {
              execSync('docker info', { stdio: 'ignore' })
              console.log('✅ Docker Desktop is now running.\n')
              break
            } catch {
              execSync('ping -n 2 127.0.0.1 >nul', { stdio: 'ignore' })
            }
          }
          break
        }
      }
    }
  }
}

console.log('🚀 Starting Bookzi (بوکزی) development environment...\n')

const composeCmd = (() => {
  try {
    execSync('docker compose version', { stdio: 'ignore' })
    return 'docker compose'
  } catch {}
  try {
    execSync('docker-compose version', { stdio: 'ignore' })
    return 'docker-compose'
  } catch {}
  return null
})()

// 1. Ensure Docker Postgres container is up and healthy (only when Docker is available)
if (composeCmd) {
  try {
    console.log('📦 Ensuring PostgreSQL Docker container is running...')
    execSync(`${composeCmd} up -d db`, { stdio: 'inherit' })

    // Wait for Postgres to be ready (healthcheck)
    console.log('⏳ Waiting for Postgres to accept connections...')
    let ready = false
    for (let i = 0; i < 30; i++) {
      try {
        execSync(`${composeCmd} exec -T db pg_isready -U ky`, {
          stdio: 'ignore',
        })
        ready = true
        break
      } catch {
        // Sleep 1 second and retry
        execSync(
          os.platform() === 'win32'
            ? 'ping -n 2 127.0.0.1 >nul'
            : 'sleep 1',
          { stdio: 'ignore' }
        )
      }
    }
    if (ready) {
      console.log('✅ Postgres container is ready.\n')
      // Ensure payload schema exists for Payload CMS isolation
      try {
        const dbName = process.env.POSTGRES_DB || 'bookzi'
        execSync(`${composeCmd} exec -T db psql -U ${process.env.POSTGRES_USER || 'ky'} -d ${dbName} -c "CREATE SCHEMA IF NOT EXISTS payload;"`, {
          stdio: 'ignore',
        })
        console.log('✅ Payload PostgreSQL schema verified.\n')
      } catch {
        // Ignored
      }
    } else {
      console.warn('⚠️ Postgres may not be fully ready yet, continuing...\n')
    }
  } catch {
    console.warn('⚠️ Docker compose skipped or Docker Desktop is not running.\n')
  }
}

import net from 'node:net'

async function checkPostgresPort() {
  return new Promise((resolve) => {
    const socket = net.createConnection({ port: 5432, host: '127.0.0.1', timeout: 500 }, () => {
      socket.destroy()
      resolve(true)
    })
    socket.on('error', () => resolve(false))
    socket.on('timeout', () => {
      socket.destroy()
      resolve(false)
    })
  })
}

const isPostgresUp = await checkPostgresPort()
if (!isPostgresUp) {
  process.env.DB_OFFLINE = 'true'
  console.log('ℹ️ PostgreSQL is offline. Instant mock/seed fallback enabled (DB_OFFLINE=true).\n')
}

// 2. Ensure Prisma schema & client are in sync (only if Postgres is online)
if (isPostgresUp) {
  try {
    console.log('🔄 Syncing Prisma database schema...')
    execSync('npx prisma db push --skip-generate', {
      stdio: 'inherit',
    })
    execSync('npx prisma generate', { stdio: 'inherit' })
    console.log('✅ Database schema and client in sync.\n')
  } catch (err) {
    console.warn('⚠️ Prisma sync skipped.\n')
  }
}

// 2b. Launch Next.js dev server first so port 3000 comes up with full CPU/RAM
// Set PAYLOAD_CI=true so Drizzle's push auto-accepts new table prompts
console.log('⚡ Starting Next.js dev server on port 3000...\n')
const nodeOptions = [
  process.env.NODE_OPTIONS || '',
  '--unhandled-rejections=warn',
]
  .filter(Boolean)
  .join(' ')

const devPort = Number(process.env.PORT || '3000')
const nextBin = path.resolve('node_modules', 'next', 'dist', 'bin', 'next')
const devProcess = spawn(process.execPath, [nextBin, 'dev', '-H', '0.0.0.0', '-p', String(devPort)], {
  stdio: ['ignore', 'inherit', 'inherit'],
  env: {
    ...process.env,
    // Tell Drizzle to auto-accept schema changes without interactive prompts
    PAYLOAD_CI: 'true',
    NODE_OPTIONS: nodeOptions,
  },
})

// 3. Ensure offline SQLite dictionary DB exists AFTER port 3000 is accepting traffic
//    (non-blocking background warm-up; avoids CPU/RAM contention during cold boot)
const offlineDictPath = path.resolve('data', 'dictionary', 'bookzi-offline.db')
const offlineDictScript = path.resolve('scripts', 'build-offline-dict.py')
if (!fs.existsSync(offlineDictPath) && fs.existsSync(offlineDictScript)) {
  const waitForServer = async () => {
    for (let i = 0; i < 60; i++) {
      const up = await new Promise((resolve) => {
        const s = net.createConnection({ port: devPort, host: '127.0.0.1', timeout: 400 }, () => {
          s.destroy()
          resolve(true)
        })
        s.on('error', () => resolve(false))
        s.on('timeout', () => {
          s.destroy()
          resolve(false)
        })
      })
      if (up) return true
      await new Promise((r) => setTimeout(r, 1000))
    }
    return false
  }

  void waitForServer().then((up) => {
    if (!up || fs.existsSync(offlineDictPath)) return
    try {
      console.log('📚 Offline dictionary DB missing — building in background...')
      const dictBuilder = spawn('python3', [offlineDictScript], {
        detached: true,
        stdio: 'ignore',
      })
      dictBuilder.on('error', () => {})
      dictBuilder.unref()
    } catch {
      // Optional background warm-up; online fallback remains active
    }
  })
}

// Forward termination signals to child
for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => {
    devProcess.kill(sig)
  })
}

devProcess.on('exit', (code, signal) => {
  console.log(`\n🛑 Next.js dev server exited (code: ${code}, signal: ${signal})\n`)
  process.exit(code ?? 0)
})
