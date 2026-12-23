import { type Database, type Dialect, isSelect, numbered, type Row } from '../server/database.ts'

interface PrismaClient {
  $queryRawUnsafe(sql: string, ...params: unknown[]): PromiseLike<unknown>
  $executeRawUnsafe(sql: string, ...params: unknown[]): PromiseLike<number>
}

/** Use an existing Prisma Client. */
export function fromPrisma(prisma: PrismaClient, dialect: Dialect): Database {
  return {
    dialect,
    async query(sql, params) {
      const text = dialect === 'postgres' ? numbered(sql) : sql
      if (isSelect(sql)) return (await prisma.$queryRawUnsafe(text, ...params)) as Row[]
      await prisma.$executeRawUnsafe(text, ...params)
      return []
    },
  }
}
