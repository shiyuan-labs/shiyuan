# syntax=docker/dockerfile:1

# Defaults keep the China mirror for production builds; CI overrides these
# args with the official Microsoft registry so image pulls stay reliable.
ARG DOTNET_SDK_IMAGE=mcr.microsoft.com/dotnet/sdk:10.0.405
ARG DOTNET_ASPNET_IMAGE=mcr.microsoft.com/dotnet/aspnet:10.0.16

FROM ${DOTNET_SDK_IMAGE} AS build
WORKDIR /src

COPY backend/Shiyuan.Api/Shiyuan.Api.csproj backend/Shiyuan.Api/packages.lock.json backend/Shiyuan.Api/
RUN --mount=type=cache,target=/root/.nuget/packages dotnet restore backend/Shiyuan.Api/Shiyuan.Api.csproj --locked-mode

COPY backend/Shiyuan.Api/ backend/Shiyuan.Api/
RUN --mount=type=cache,target=/root/.nuget/packages dotnet publish backend/Shiyuan.Api/Shiyuan.Api.csproj -c Release -o /app/publish --no-restore /p:UseAppHost=false

FROM ${DOTNET_ASPNET_IMAGE} AS runtime
WORKDIR /app
ENV ASPNETCORE_URLS=http://+:8080
EXPOSE 8080
RUN apt-get update \
    && DEBIAN_FRONTEND=noninteractive apt-get upgrade -y --no-install-recommends \
    && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends libgssapi-krb5-2 pngquant \
    && rm -rf /var/lib/apt/lists/* \
    && mkdir -p /app/wwwroot/uploads/avatars \
    && chown -R app:app /app/wwwroot
COPY --from=build --chown=app:app /app/publish .
USER app
ENTRYPOINT ["dotnet", "Shiyuan.Api.dll"]
