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
    private static void MapAdminSupportAccessApi(RouteGroupBuilder admin)
    {
        MapAdminSupportCommerceApi(admin);
        MapAdminOrganizationAccessApi(admin);
        MapAdminMediaLibraryApi(admin);
    }
}
