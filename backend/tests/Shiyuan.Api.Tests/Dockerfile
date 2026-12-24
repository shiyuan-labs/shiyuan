# syntax=docker/dockerfile:1

FROM mcr.microsoft.com/dotnet/sdk:10.0.405 AS build
WORKDIR /src

COPY backend/Shiyuan.Api/Shiyuan.Api.csproj backend/Shiyuan.Api/packages.lock.json backend/Shiyuan.Api/
COPY backend/tests/Shiyuan.Api.Tests/Shiyuan.Api.Tests.csproj backend/tests/Shiyuan.Api.Tests/packages.lock.json backend/tests/Shiyuan.Api.Tests/
RUN dotnet restore backend/tests/Shiyuan.Api.Tests/Shiyuan.Api.Tests.csproj --locked-mode

COPY backend/Shiyuan.Api/ backend/Shiyuan.Api/
COPY backend/tests/Shiyuan.Api.Tests/ backend/tests/Shiyuan.Api.Tests/
RUN dotnet publish backend/tests/Shiyuan.Api.Tests/Shiyuan.Api.Tests.csproj -c Release -o /app/testpublish /p:UseAppHost=false

FROM mcr.microsoft.com/dotnet/sdk:10.0.405 AS runtime
WORKDIR /app
COPY --from=build /app/testpublish .
ENTRYPOINT ["dotnet", "vstest", "Shiyuan.Api.Tests.dll"]
