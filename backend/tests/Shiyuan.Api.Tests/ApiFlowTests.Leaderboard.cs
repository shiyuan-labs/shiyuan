using System.Net;
using System.Text.Json;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Shiyuan.Api.Data;
using Shiyuan.Api.Platform.Growth;

namespace Shiyuan.Api.Tests;

public partial class ApiFlowTests
{
    [Fact]
    public async Task Leaderboard_Orders_By_Experience_Then_Registration_Then_Name()
    {
        var first = await RegisterAndLoginAsync();
        var second = await RegisterAndLoginAsync();
        var third = await RegisterAndLoginAsync();
        var fourth = await RegisterAndLoginAsync();
        var tiedTime = DateTime.UtcNow.AddMinutes(-2);

        using (var scope = _factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var firstUser = await db.Users.FirstAsync(x => x.Id == first.User.Id);
            var secondUser = await db.Users.FirstAsync(x => x.Id == second.User.Id);
            var thirdUser = await db.Users.FirstAsync(x => x.Id == third.User.Id);
            var fourthUser = await db.Users.FirstAsync(x => x.Id == fourth.User.Id);

            firstUser.Name = "TopA";
            firstUser.Experience = 900_000;
            firstUser.Level = UserLeveling.LevelForExperience(firstUser.Experience);
            firstUser.CreatedAt = DateTime.UtcNow.AddMinutes(-3);

            secondUser.Name = "zzz";
            secondUser.Experience = 900_000;
            secondUser.Level = UserLeveling.LevelForExperience(secondUser.Experience);
            secondUser.CreatedAt = tiedTime;

            thirdUser.Name = "aaa";
            thirdUser.Experience = 900_000;
            thirdUser.Level = UserLeveling.LevelForExperience(thirdUser.Experience);
            thirdUser.CreatedAt = tiedTime;

            fourthUser.Name = "TopD";
            fourthUser.Experience = 800_000;
            fourthUser.Level = UserLeveling.LevelForExperience(fourthUser.Experience);
            fourthUser.CreatedAt = DateTime.UtcNow.AddMinutes(-1);
            await db.SaveChangesAsync();
        }

        using var client = CreateAuthorizedClient(second.Token);
        var response = await client.GetAsync("/api/account/leaderboard");
        response.StatusCode.Should().Be(HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
        var payload = JsonDocument.Parse(await response.Content.ReadAsStringAsync()).RootElement;
        var items = payload.GetProperty("items").EnumerateArray().ToList();

        payload.GetProperty("myRank").GetInt32().Should().Be(3);
        items.Should().HaveCountLessOrEqualTo(50);
        items.Take(4).Select(x => x.GetProperty("id").GetInt32()).Should().ContainInOrder(
            first.User.Id,
            third.User.Id,
            second.User.Id,
            fourth.User.Id);
        items[0].GetProperty("rank").GetInt32().Should().Be(1);
        items[0].GetProperty("name").GetString().Should().Be("TopA");
    }
}
