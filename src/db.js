import mysql from 'mysql2/promise';

export function createPool(connection) {
  const pool = mysql.createPool({ ...connection, connectionLimit: 10, timezone: '+07:00' });
  // Same clock on every server, whatever its own setting is.
  pool.on('connection', (c) => c.query("SET time_zone = '+07:00'"));
  return pool;
}

/** Runs fn in one transaction. Deadlocks are retried, so fn may only touch the database. */
export async function tx(pool, fn) {
  for (let attempt = 1; ; attempt += 1) {
    const connection = await pool.getConnection();
    try {
      await connection.query('SET TRANSACTION ISOLATION LEVEL READ COMMITTED');
      await connection.beginTransaction();
      const result = await fn(connection);
      await connection.commit();
      return result;
    } catch (error) {
      await connection.rollback();
      if (error.code !== 'ER_LOCK_DEADLOCK' || attempt >= 3) throw error;
    } finally { connection.release(); }
  }
}
