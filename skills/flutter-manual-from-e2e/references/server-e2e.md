# Server e2e: seed, scenario tests, e2e server, runner

These examples use Serverpod 3 and a disposable Postgres database in Docker. Adapt the service and endpoint names to the app.

## Login seam (production code, tiny)

```dart
/// Builds the domain controller check of a password login.
typedef LdapCredentialValidatorFactory = LdapCredentialValidator Function(Session session);

class AuthEndpoint extends Endpoint {
  /// Test servers replace it with a fake directory; production keeps the real LDAP check.
  static LdapCredentialValidatorFactory ldapCredentialValidatorFactory =
      (session) => LdapCredentialValidator(acceptBadCertificate: false, session: session);
  ...
  // in loginDomain:
  final info = await ldapCredentialValidatorFactory(session).validate(uid, password);
```

Static fields on an endpoint class are ignored by the Serverpod generator; no regeneration needed.

## `manual_world.dart` (seed + fake directory)

```dart
class ManualDirectory extends LdapCredentialValidator {
  ManualDirectory(this.logins, this.password) : super(acceptBadCertificate: true);
  final Set<String> logins; final String password;
  @override
  Future<LdapUserInfo?> validate(String username, String pw) async =>
      logins.contains(username.toLowerCase()) && pw == password ? LdapUserInfo(username: username) : null;
}

class ManualWorld { /* fixtures, people by key -> (userInfoId, login), pool/catalog ids by key, item ids by key */ }

Future<ManualWorld> seedManualWorld(Session session, ManualFixtures fx) async { ... }
```

Seeding rules:
- Fixtures are read from `../tools/manual_screenshots/fixtures/manual_world.json` relative to the server package
  (resolve from `Directory.current`, fail with a clear message if missing).
- Accounts the way the real sync/HR import creates them (`UserInfo` with the AD identifier, the app's `User` row,
  role assignment, scopes from the role), so login goes through the production path.
- Domain data through the **real write services as the right people** (create as the secretary, comment as the
  executor), so history/audit/ownership screens show real rows. Insert directly only what has no service.
- Return ids by fixture key; tests and the e2e server's `/reset` answer use them, never hard-coded numbers.
- In a shared test database, push identity sequences far up once (`setval(..., 10000000)`) so fixed small ids of
  other tests never collide; the e2e server's own database starts empty anyway.

## `manual_world_scenario_test.dart`

```dart
void main() {
  withServerpod('Given the manual world', rollbackDatabase: RollbackDatabase.afterAll, (sessionBuilder, endpoints) {
    late ManualWorld world;
    setUpAll(() async {
      loadEnv('test/e2e/manual_world.env');           // USAGE etc. for this test file
      world = await seedManualWorld(sessionBuilder.build(), ManualFixtures.load());
      AuthEndpoint.ldapCredentialValidatorFactory = (_) => world.directory;
    });
    tearDownAll(() => AuthEndpoint.ldapCredentialValidatorFactory = /* the production default */);

    Future<TestSessionBuilder> logIn(String key) async {
      final r = await endpoints.auth.loginDomain(sessionBuilder, world.login(key), world.password);
      expect(r.success, isTrue);
      return sessionBuilder.copyWith(authentication: AuthenticationOverride.authenticationInfo(
        '${r.userInfo!.id}', {for (final n in r.userInfo!.scopeNames) ?AppScope.byName[n]}, authId: '${r.keyId}'));
    }

    test('everyone logs in through AD; a wrong password is refused', () async { ... });
    test('the executor sees the table and fills this week', () async { ... });
    test('a viewer may read but not edit', () async { expect(() => ..., throwsA(isA<NotAuthorizedException>())); });
    ...
  });
}
```

One test per manual chapter, in the manual's order, each asserting the server state the screenshot will show.
Include refusals: they document the permission model the manual describes ("only the admin can…").

## `serve_manual_world.dart` (server for the browser tests)

Start Serverpod yourself instead of the production `run()` when `run()` reloads env or schedules jobs:

```dart
Future<void> main(List<String> args) async {
  loadEnv();
  env.addAll({'NOTIFICATIONS_ENABLED': 'false', 'SYNC_ENABLED': 'false'}); // after loadEnv
  final pod = Serverpod(args, Protocol(), AppEndpoints(), authenticationHandler: auth.authenticationHandler);
  // cloud storages / routes the screens need (attachments, config.json)
  await pod.start();
  var world = await withSession(pod, (s) => seedManualWorld(s, fixtures));
  AuthEndpoint.ldapCredentialValidatorFactory = (_) => world.directory;
  final control = await HttpServer.bind(InternetAddress.loopbackIPv4, controlPort);   // API port + 3 by default
  control.listen(...POST /reset -> TRUNCATE + pod.caches.clear() + seed -> JSON ids...);
  stdout.writeln('MANUAL WORLD READY on http://localhost:${pod.config.apiServer.port}/');
}
```

Reset:
```sql
SELECT quote_ident(tablename) FROM pg_tables WHERE schemaname = 'public'
  AND tablename NOT IN ('serverpod_migrations', 'serverpod_runtime_settings')
  AND tablename NOT LIKE 'serverpod\_%log' AND tablename NOT LIKE 'serverpod\_health\_%';
-- then: TRUNCATE <all> RESTART IDENTITY CASCADE
```
Serialize resets (a `Future` chain) so two never overlap. Login keys go with their table: every client is logged out.

Serverpod 3 reads config overrides from env: `SERVERPOD_DATABASE_HOST/PORT/NAME/PASSWORD`,
`SERVERPOD_API_SERVER_PORT`, `SERVERPOD_API_SERVER_PUBLIC_PORT`, `SERVERPOD_INSIGHTS_SERVER_PORT`,
`SERVERPOD_WEB_SERVER_PORT`, `SERVERPOD_REDIS_ENABLED=false`, `SERVERPOD_FUTURE_CALL_EXECUTION_ENABLED=false`.
Start with `dart run test/e2e/serve_manual_world.dart --mode test --apply-migrations` (or `development` if the login
policy needs it; never `production`).

## Fresh-database check

Serverpod builds an empty database from the newest `migrations/<version>/definition.sql` alone; hand-written SQL in
`migration.sql` files (extensions, text-search configs, raw tables, triggers, CHECK constraints) never runs there.
Hand-made migration folders copied from an older one also keep the old version row in `definition.sql`. So the e2e
database (dropped and created every run) is the first place that shows what a new deployment would miss.

1. List what raw SQL and the app need (`unsafeQuery` strings, `grep -E "CREATE (EXTENSION|FUNCTION|TRIGGER|TEXT
   SEARCH)|DO \$\$|ADD CONSTRAINT" migrations/*/migration.sql`) and compare with the newest `definition.sql`.
2. Fix it at the source (ask first if it touches production migrations): keep the unmanaged schema in one file
   (`migrations/unmanaged_schema.sql`), a small script that copies it between markers into the newest
   `definition.sql` and corrects its version row, and a unit test that fails when a new `create-migration` dropped it.
   Document the sync step next to the codegen commands.
3. Make the e2e server check the result after migrating (`to_regclass`, `pg_extension`, `pg_trigger`, `pg_constraint`)
   and stop with the fix command, so the harness keeps proving the fresh path. Database files that the SQL reads (e.g. a
   `vietnamese.stop` stop-word file) must exist in the test container: the runner checks and prints how to recreate it.

Stopgap only when the user does not want the migrations touched: a `fresh_database_prelude.sql` piped by the runner
plus a second `ServerMigrationManager(Directory.current).migrateToLatest` pass after `pod.start()` — and report the gap.

## Runner (Node, cross-shell)

1. `docker compose --profile test up -d postgres_test` if not running; wait for `pg_isready`.
2. `psql -c "DROP DATABASE IF EXISTS <e2e_db> WITH (FORCE);" -c "CREATE DATABASE <e2e_db>;"` via `docker compose exec -T`.
3. Read the test DB password from `config/passwords.yaml` (`test: database:`), set the env overrides, spawn the server,
   pipe its output to `build/e2e_server.log`, wait (≤ 4 min) for `MANUAL WORLD READY`; fail with the log tail if the
   process exits first.
4. Run the browser scenarios; always stop the server in `finally` — on Windows `dart run` spawns a child VM, so kill
   the tree (`taskkill /pid <pid> /T /F`).
