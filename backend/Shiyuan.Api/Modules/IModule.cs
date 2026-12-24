namespace Shiyuan.Api.Modules;

/// <summary>
/// A vertical module owns its endpoints and service registrations.
/// New features should live in a module instead of ApiMappings.*.cs.
/// </summary>
public interface IModule
{
    void MapEndpoints(WebApplication app);
}
