export type SqlValue = string | number | null;

export interface QueryResult<Row = unknown> {
  results: Row[];
  meta: { changes: number };
}

export interface SqlStatement {
  bind(...args: SqlValue[]): SqlStatement;
  first<Row>(): Promise<Row | null>;
  all<Row>(): Promise<QueryResult<Row>>;
  run(): Promise<QueryResult>;
}

export interface SqlDatabase {
  prepare(sql: string): SqlStatement;
  batch<Row>(statements: SqlStatement[]): Promise<QueryResult<Row>[]>;
}
