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
    private static void MapAuthAndPublicApi(RouteGroupBuilder auth, RouteGroupBuilder api)
    {
        MapAuthApi(auth);
        MapAuthVerificationApi(auth);
        MapPublicCatalogContentApi(api);
        MapPublicCommerceApi(api);
        MapPublicSecurityApi(api);
    }
}
