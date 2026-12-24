using Microsoft.AspNetCore.Authorization;
using Microsoft.EntityFrameworkCore;
using System.Text;
using Shiyuan.Api.Contracts;
using Shiyuan.Api.Data;
using Shiyuan.Api.Domain;
using Shiyuan.Api.Infrastructure;

namespace Shiyuan.Api.Features;

public static partial class ApiMappings
{
    private static void MapAdminOrganizationStructureApi(RouteGroupBuilder admin)
    {
        admin.MapGet("/organizations", async (string? search, int? page, int? pageSize, AppDbContext db) =>
        {
            var query = db.Organizations.AsNoTracking().AsQueryable();
            if (!string.IsNullOrWhiteSpace(search))
            {
                var keyword = search.Trim();
                query = query.Where(x => x.Name.Contains(keyword) || x.Code.Contains(keyword) || x.Description.Contains(keyword));
            }
            var ordered = query.OrderBy(x => x.SortOrder).ThenByDescending(x => x.CreatedAt);
            var paged = page.HasValue || pageSize.HasValue;
            var safePageSize = Math.Clamp(pageSize ?? 20, 1, 100);
            var safePage = Math.Max(page ?? 1, 1);
            var total = paged ? await query.CountAsync() : 0;
            var totalPages = paged ? Math.Max(1, (int)Math.Ceiling(total / (double)safePageSize)) : 1;
            if (paged) safePage = Math.Min(safePage, totalPages);
            var organizations = paged
                ? await ordered.Skip((safePage - 1) * safePageSize).Take(safePageSize).ToListAsync()
                : await ordered.ToListAsync();
            var departments = await db.Departments.OrderBy(x => x.SortOrder).ThenByDescending(x => x.CreatedAt).ToListAsync();
            var users = await db.Users.Where(x => x.OrganizationId.HasValue || x.DepartmentId.HasValue).ToListAsync();
            var userMap = users.ToDictionary(x => x.Id, x => x.Name);

            var items = organizations.Select(organization => new
            {
                organization.Id,
                organization.Name,
                organization.Code,
                organization.Description,
                organization.SortOrder,
                organization.IsActive,
                memberCount = users.Count(x => x.OrganizationId == organization.Id),
                departments = departments.Where(x => x.OrganizationId == organization.Id).Select(department => new
                {
                    department.Id,
                    department.OrganizationId,
                    department.Name,
                    department.Code,
                    department.Description,
                    department.SortOrder,
                    department.IsActive,
                    department.LeaderUserId,
                    leaderUserName = department.LeaderUserId.HasValue ? userMap.GetValueOrDefault(department.LeaderUserId.Value) : null,
                    memberCount = users.Count(x => x.DepartmentId == department.Id),
                    department.CreatedAt
                }),
                organization.CreatedAt
            }).ToList();

            return paged
                ? Results.Ok(new { items, total, page = safePage, pageSize = safePageSize, totalPages })
                : Results.Ok(items);
        });

        admin.MapPost("/organizations", async (AdminUpsertOrganizationRequest request, HttpContext context, AppDbContext db) =>
        {
            var validation = ValidateOrganizationRequest(request);
            if (!validation.Success) return Results.BadRequest(new { message = validation.ErrorMessage });
            var code = NormalizeOrganizationCode(request.Code);
            if (await db.Organizations.AnyAsync(x => x.Code == code))
                return Results.BadRequest(new { message = "组织编码已存在" });

            var organization = new Organization();
            ApplyOrganization(organization, request);
            db.Organizations.Add(organization);
            await db.SaveChangesAsync();
            await WriteAuditLogAsync(db, context, "OrganizationCreated", "Organization", organization.Id.ToString(), $"创建组织：{organization.Name} ({organization.Code})");
            return Results.Ok(ToOrganizationDto(organization));
        });

        admin.MapPut("/organizations/{id:int}", async (int id, AdminUpsertOrganizationRequest request, HttpContext context, AppDbContext db) =>
        {
            var organization = await db.Organizations.FindAsync(id);
            if (organization is null) return Results.NotFound();
            var validation = ValidateOrganizationRequest(request);
            if (!validation.Success) return Results.BadRequest(new { message = validation.ErrorMessage });
            var code = NormalizeOrganizationCode(request.Code);
            if (await db.Organizations.AnyAsync(x => x.Code == code && x.Id != id))
                return Results.BadRequest(new { message = "组织编码已存在" });

            var before = $"{organization.Name} / {organization.Code} / active={organization.IsActive}";
            ApplyOrganization(organization, request);
            await db.SaveChangesAsync();
            await WriteAuditLogAsync(db, context, "OrganizationUpdated", "Organization", organization.Id.ToString(), $"更新组织；之前：{before}；之后：{organization.Name} / {organization.Code} / active={organization.IsActive}");
            return Results.Ok(ToOrganizationDto(organization));
        });

        admin.MapDelete("/organizations/{id:int}", async (int id, HttpContext context, AppDbContext db) =>
        {
            var organization = await db.Organizations.FindAsync(id);
            if (organization is null) return Results.NotFound();
            if (await db.Departments.AnyAsync(x => x.OrganizationId == id))
                return Results.BadRequest(new { message = "该组织下仍有关联部门，无法删除" });
            if (await db.Users.AnyAsync(x => x.OrganizationId == id))
                return Results.BadRequest(new { message = "仍有用户绑定该组织，无法删除" });

            var name = organization.Name;
            db.Organizations.Remove(organization);
            await db.SaveChangesAsync();
            await WriteAuditLogAsync(db, context, "OrganizationDeleted", "Organization", id.ToString(), $"删除组织：{name}");
            return Results.Ok(new { deleted = true });
        });

        admin.MapGet("/departments", async (string? search, int? organizationId, int? page, int? pageSize, AppDbContext db) =>
        {
            var query = db.Departments.AsNoTracking().AsQueryable();
            if (!string.IsNullOrWhiteSpace(search))
            {
                var keyword = search.Trim();
                query = query.Where(x => x.Name.Contains(keyword) || x.Code.Contains(keyword) || x.Description.Contains(keyword));
            }
            if (organizationId.HasValue) query = query.Where(x => x.OrganizationId == organizationId.Value);
            var ordered = query.OrderBy(x => x.SortOrder).ThenByDescending(x => x.CreatedAt);
            var paged = page.HasValue || pageSize.HasValue;
            var safePageSize = Math.Clamp(pageSize ?? 20, 1, 100);
            var safePage = Math.Max(page ?? 1, 1);
            var total = paged ? await query.CountAsync() : 0;
            var totalPages = paged ? Math.Max(1, (int)Math.Ceiling(total / (double)safePageSize)) : 1;
            if (paged) safePage = Math.Min(safePage, totalPages);
            var departments = paged
                ? await ordered.Skip((safePage - 1) * safePageSize).Take(safePageSize).ToListAsync()
                : await ordered.ToListAsync();
            var organizations = await db.Organizations.ToDictionaryAsync(x => x.Id, x => x.Name);
            var userMap = await db.Users.ToDictionaryAsync(x => x.Id, x => x.Name);

            var items = departments.Select(d => new
            {
                d.Id,
                d.OrganizationId,
                organizationName = organizations.GetValueOrDefault(d.OrganizationId),
                d.Name,
                d.Code,
                d.Description,
                d.SortOrder,
                d.IsActive,
                d.LeaderUserId,
                leaderUserName = d.LeaderUserId.HasValue ? userMap.GetValueOrDefault(d.LeaderUserId.Value) : null,
                d.CreatedAt
            }).ToList();

            return paged
                ? Results.Ok(new { items, total, page = safePage, pageSize = safePageSize, totalPages })
                : Results.Ok(items);
        });

        admin.MapPost("/departments", async (AdminUpsertDepartmentRequest request, HttpContext context, AppDbContext db) =>
        {
            var validation = await ValidateDepartmentRequestAsync(db, request);
            if (!validation.Success) return Results.BadRequest(new { message = validation.ErrorMessage });
            var code = NormalizeDepartmentCode(request.Code);
            if (await db.Departments.AnyAsync(x => x.Code == code))
                return Results.BadRequest(new { message = "部门编码已存在" });

            var department = new Department();
            ApplyDepartment(department, request);
            db.Departments.Add(department);
            await db.SaveChangesAsync();
            await WriteAuditLogAsync(db, context, "DepartmentCreated", "Department", department.Id.ToString(), $"创建部门：{department.Name} ({department.Code})");
            return Results.Ok(ToDepartmentDto(department, await ResolveUserNameAsync(db, department.LeaderUserId)));
        });

        admin.MapPut("/departments/{id:int}", async (int id, AdminUpsertDepartmentRequest request, HttpContext context, AppDbContext db) =>
        {
            var department = await db.Departments.FindAsync(id);
            if (department is null) return Results.NotFound();
            var validation = await ValidateDepartmentRequestAsync(db, request);
            if (!validation.Success) return Results.BadRequest(new { message = validation.ErrorMessage });
            var code = NormalizeDepartmentCode(request.Code);
            if (await db.Departments.AnyAsync(x => x.Code == code && x.Id != id))
                return Results.BadRequest(new { message = "部门编码已存在" });

            var before = $"{department.Name} / {department.Code} / active={department.IsActive}";
            ApplyDepartment(department, request);
            await db.SaveChangesAsync();
            await WriteAuditLogAsync(db, context, "DepartmentUpdated", "Department", department.Id.ToString(), $"更新部门；之前：{before}；之后：{department.Name} / {department.Code} / active={department.IsActive}");
            return Results.Ok(ToDepartmentDto(department, await ResolveUserNameAsync(db, department.LeaderUserId)));
        });

        admin.MapDelete("/departments/{id:int}", async (int id, HttpContext context, AppDbContext db) =>
        {
            var department = await db.Departments.FindAsync(id);
            if (department is null) return Results.NotFound();
            if (await db.Users.AnyAsync(x => x.DepartmentId == id))
                return Results.BadRequest(new { message = "仍有用户绑定该部门，无法删除" });

            var name = department.Name;
            db.Departments.Remove(department);
            await db.SaveChangesAsync();
            await WriteAuditLogAsync(db, context, "DepartmentDeleted", "Department", id.ToString(), $"删除部门：{name}");
            return Results.Ok(new { deleted = true });
        });
    }

}
