module.exports = {
  apps: [
    {
      name: 'beautyroom-web',
      script: './build/index.js',
      cwd: __dirname,
      instances: 1,
      exec_mode: 'fork',
      node_args: '--env-file=.env',
      autorestart: true,
      watch: false,
      max_memory_restart: '350M',
      env: {
        NODE_ENV: 'production',
        HOST: '127.0.0.1',
        PORT: 3000
      },
      time: true
    }
  ]
};
