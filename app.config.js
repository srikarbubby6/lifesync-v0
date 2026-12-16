// Adds the web demo's base path (set by scripts/build-demo.sh) to app.json. Phones are unaffected.
module.exports = ({ config }) => ({
  ...config,
  experiments: {
    ...(config.experiments ?? {}),
    ...(process.env.LIFESYNC_WEB_BASE ? { baseUrl: process.env.LIFESYNC_WEB_BASE } : {}),
  },
});
