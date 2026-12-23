/** Something the person running ossia can fix, and how. */
export class Problem extends Error {
  override name = 'Problem'
  readonly fix: string

  constructor(message: string, fix: string) {
    super(message)
    this.fix = fix
  }
}
