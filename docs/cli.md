# Commands

Run them with `npx ossia`. Every command accepts `--help`, and `--json` for output that programs can read. A command that fails exits with 1, and says how to fix the problem. Colour is only used in a terminal, and `NO_COLOR` turns it off.

## `init`

Add ossia to a project. Safe to run again.

| Option | Meaning |
| --- | --- |
| `--dry-run` | Show the changes only |
| `--yes` | Don't ask |
| `--dialect` | `postgres`, `mysql` or `sqlite`, if the guess is wrong |
| `--orm` | `drizzle`, `prisma` or `none`, if the guess is wrong |
| `--own-user` | Connect as [a separate database user](databases.md#extra-security-a-user-for-ossia), for extra security |
| `--operators` | Emails that may see results, separated by commas. Needs better-auth or Clerk |
| `--test` | A component to start testing |
| `--goal` | What that test should get more of |

In a terminal, `init` asks for any of the last three you leave out.

## `database`

Give ossia [its own database user and schema](databases.md#extra-security-a-user-for-ossia). Prints the SQL and the `OSSIA_DATABASE_URL` to use. The password is new each time.

| Option | Meaning |
| --- | --- |
| `--apply` | Run the SQL now, using `DATABASE_URL` |
| `--name` | Name for the user and the schema. Defaults to `ossia` |
| `--dialect` | `postgres` or `mysql`, if the guess is wrong |

## `split <file>`

Start testing a component. A new goal is added to `ossia.json`: as a browser goal if the component has a matching `data-goal`, or else as a server goal.

It also lists any Client Components that import the file. Pages that use them need [`<ossia.Provider>`](components.md#client-components).

| Option | Meaning |
| --- | --- |
| `--goal` | What decides the result. Defaults to `engaged` |
| `--id` | Name for the test. Defaults to one based on the file |
| `--unit` | `visitor` or `account` |
| `--days` | Days the test takes on new people |
| `--window` | Days each person has to reach the goal |

## `generate`

Update generated files. You rarely need this, because `next dev` does it for you. `--watch` keeps running, and `--force` overwrites a generated file that someone edited. Your formatter can change spacing, semicolons, commas and quotes in them. That doesn't count as an edit.

## `check`

Fail if a generated file is out of date. `next build` makes the same check.

## `list`

Show the tests in this project.

## `report [test]`

Show results.

| Option | Meaning |
| --- | --- |
| `--url` | Read them from [a deployed app](production.md#from-your-computer), using `OSSIA_TOKEN` |
| `--version` | Show an earlier version of the test |
| `--database` | Use this database address |

## `stop <test>`

Stop taking on new people. Visitors still see both variants until you promote one.

## `promote <test> <A|B>`

Keep one variant and delete the other. The variants must be committed first, so that you can go back. Results stay in the database.

| Option | Meaning |
| --- | --- |
| `--dry-run` | Show the changes only |
| `--no-check` | Skip type checking |
| `--force` | Delete variants that aren't committed |

## `plan`

See how small a change you could detect: `npx ossia plan --people 3000 --rate 4.2%`.

## `schema`

Print the tables, to add to [your own schema](databases.md#use-the-client-you-have). Accepts `--orm` and `--dialect`.

## `prune`

Finish tests that are over and delete individual rows. This happens by itself while your site has traffic.

## `doctor`

Check the setup, and explain anything that's missing.
