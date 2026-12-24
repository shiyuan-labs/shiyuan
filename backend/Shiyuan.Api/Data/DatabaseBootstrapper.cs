using Microsoft.EntityFrameworkCore;

namespace Shiyuan.Api.Data;

public static class DatabaseBootstrapper
{
    public static void Initialize(AppDbContext db)
    {
        db.Database.EnsureCreated();
    }

    /// <summary>
    /// EF Core probes __EFMigrationsHistory on a fresh database and logs the
    /// expected "relation does not exist" error before creating it. Pre-create
    /// the table so first boot has clean logs.
    /// </summary>
    public static void InitializePostgres(AppDbContext db, bool migrate = true)
    {
        if (!migrate)
        {
            // The application role has no DDL privileges. It may only read the
            // migration history and refuse to start when the migrator task has
            // not run yet.
            try
            {
                var pending = db.Database.GetPendingMigrations().ToList();
                if (pending.Count > 0)
                {
                    throw new InvalidOperationException(
                        $"Database has {pending.Count} pending migration(s) ({string.Join(", ", pending)}). Run the migrate task before starting the API.");
                }
            }
            catch (InvalidOperationException)
            {
                throw;
            }
            catch (Exception exception)
            {
                throw new InvalidOperationException(
                    "Unable to verify database migrations. Run the migrate task before starting the API.",
                    exception);
            }
            return;
        }

        db.Database.ExecuteSqlRaw(
            @"CREATE TABLE IF NOT EXISTS ""__EFMigrationsHistory"" (
                ""MigrationId"" character varying(150) NOT NULL,
                ""ProductVersion"" character varying(32) NOT NULL,
                CONSTRAINT ""PK___EFMigrationsHistory"" PRIMARY KEY (""MigrationId"")
            );");
        db.Database.Migrate();
    }
}
