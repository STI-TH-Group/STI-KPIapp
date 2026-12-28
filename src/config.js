export function dbConfig(env, { user, password, database } = {}) {
  const need = (name, value) => { if (!value) throw new Error(`Missing setting: ${name}`); return value; };
  return {
    host: need('DB_HOST', env.DB_HOST),
    port: Number(env.DB_PORT || 3306),
    user: need('DB_USER', user ?? env.DB_USER),
    password: need('DB_PASSWORD', password ?? env.DB_PASSWORD),
    database: need('DB_NAME', database ?? env.DB_NAME),
    charset: 'utf8mb4',
    dateStrings: true,
    decimalNumbers: true,
    // Encrypted; the certificate is checked only when DB_SSL_CA holds the server's CA (PEM text).
    ssl: env.DB_SSL === 'false' ? undefined : { rejectUnauthorized: Boolean(env.DB_SSL_CA), ca: env.DB_SSL_CA || undefined },
  };
}

export function appConfig(env) {
  // Trying a later month on a developer's computer. Anywhere else the setting is ignored.
  const development = env.ENVIRONMENT_NAME === 'Development', tryYear = development && /^20\d\d$/.test(env.TRY_FIRST_YEAR ?? '') ? Number(env.TRY_FIRST_YEAR) : undefined;
  const tryDate = env.ENVIRONMENT_NAME === 'Development' && /^20\d\d-\d\d-\d\d$/.test(env.TRY_DATE ?? '') ? env.TRY_DATE : '';
  return {
    firstYear: tryYear, // opens a year before the first real one, for test data
    today: tryDate ? () => tryDate : undefined,
    port: Number(env.PORT || 3000), host: env.HOST || undefined, // HOST=127.0.0.1: this computer only. Empty: every network, as a container needs
    // With a certificate the app serves HTTPS itself. Behind an HTTPS proxy, set COOKIE_SECURE=true instead.
    tlsCert: env.TLS_CERT || '', tlsKey: env.TLS_KEY || '', tlsPort: Number(env.TLS_PORT || 3443),
    cookieSecure: env.COOKIE_SECURE === 'true' || Boolean(env.TLS_CERT),
    // Sign-in from outside through Cloudflare Access; without both, nobody gets in from outside.
    access: { team: env.ACCESS_TEAM || '', aud: env.ACCESS_AUD || '' },
    trustProxy: env.TRUST_PROXY === 'true',
    environmentName: tryDate ? `Trying ${tryDate}` : tryYear ? 'Trial, test data' : env.ENVIRONMENT_NAME || '',
    sessionHours: 8,
  };
}
