using Shiyuan.Api.Modules.System;

namespace Shiyuan.Api.Modules;

public static class ModuleExtensions
{
    public static IServiceCollection AddShiyuanModules(this IServiceCollection services)
    {
        services.AddSingleton<IModule, SystemModule>();
        return services;
    }

    public static void MapShiyuanModules(this WebApplication app)
    {
        foreach (var module in app.Services.GetServices<IModule>())
        {
            module.MapEndpoints(app);
        }
    }
}
