module.exports = {
  apps: [
    {
      name: 'quotemetrip-staging-api',
      script: 'src/server.js',
      cwd: '/var/www/quotemetrip/staging/backend',
      instances: 1,
      exec_mode: 'fork',
      autorestart: true,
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
      error_file: '/var/log/pm2/quotemetrip-staging-error.log',
      out_file: '/var/log/pm2/quotemetrip-staging-out.log',
      merge_logs: true,
      time: true
    }
  ]
};
