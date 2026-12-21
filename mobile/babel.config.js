module.exports = function (api) {
  api.cache(true);
  return {
    presets: ['babel-preset-expo'],
    // Drizzle Kit genera drizzle/migrations.js importando los .sql; este plugin
    // los convierte en strings para que Metro (y Jest) puedan empaquetarlos.
    plugins: [['inline-import', { extensions: ['.sql'] }]],
  };
};
