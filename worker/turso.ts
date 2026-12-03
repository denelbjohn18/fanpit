import type { Client, ResultSet } from '@libsql/client';
import type { QueryResult, SqlDatabase, SqlStatement, SqlValue } from './database.ts';

function queryResult<Row>(result: ResultSet): QueryResult<Row> {
  return {
    results: result.rows.map((row) => ({ ...row }) as Row),
    meta: { changes: result.rowsAffected },
  };
}

class TursoStatement implements SqlStatement {
  readonly client: Client;
  readonly sql: string;
  readonly args: SqlValue[];

  constructor(client: Client, sql: string, args: SqlValue[] = []) {
    this.client = client;
    this.sql = sql;
    this.args = args;
  }

  bind(...args: SqlValue[]) {
    return new TursoStatement(this.client, this.sql, args);
  }

  async all<Row>() {
    return queryResult<Row>(await this.client.execute({ sql: this.sql, args: this.args }));
  }

  async first<Row>() {
    return (await this.all<Row>()).results[0] ?? null;
  }

  run() {
    return this.all<unknown>();
  }
}

export function tursoDatabase(client: Client): SqlDatabase {
  return {
    prepare(sql) {
      return new TursoStatement(client, sql);
    },
    async batch<Row>(statements: SqlStatement[]) {
      const commands = statements.map((statement) => {
        if (!(statement instanceof TursoStatement)) throw new TypeError('Expected a Turso statement.');
        return { sql: statement.sql, args: statement.args };
      });
      return (await client.batch(commands, 'write')).map(queryResult<Row>);
    },
  };
}
