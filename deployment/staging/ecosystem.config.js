// ==============================================================================
// QuoteMeTrip — PM2 Staging Process Configuration
// Application: quotemetrip-staging-api
// ==============================================================================

module.exports = {
  apps: [
    {
      name: 'quotemetrip-staging-api',
      script: './src/server.js',
      cwd: '/var/www/quotemetrip/staging/backend',
      instances: 1, // Staging can run 1 or 2 cluster instances
      exec_mode: 'fork',
      watch: false,
      max_memory_restart: '1G',
      env: {
        NODE_ENV: 'staging',
        PORT: 5001
      },
      env_staging: {
        NODE_ENV: 'staging',
        PORT: 5001
      },
      kill_timeout: 5000,
      listen_timeout: 10000,
      log_date_format: 'YYYY-MM-DD HH:mm:ss Z',
      error_file: '/var/log/pm2/quotemetrip-staging-error.log',
      out_file: '/var/log/pm2/quotemetrip-staging-out.log',
      merge_logs: true,
      autorestart: true,
      restart_delay: 4000,
      min_uptime: '10s',
      max_restarts: 10
    }
  ]
};
