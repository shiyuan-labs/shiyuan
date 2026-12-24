using FluentAssertions;
using Shiyuan.Api.Platform.Moderation;

namespace Shiyuan.Api.Tests;

public class NicknamePolicyTests
{
    [Theory]
    [InlineData("管理员")]
    [InlineData("管理員")]
    [InlineData("我是管理员")]
    [InlineData("系统管理员")]
    [InlineData("官方客服")]
    [InlineData("站長")]
    [InlineData("客服小助手")]
    [InlineData("审核员")]
    [InlineData("运营小编")]
    [InlineData("admin")]
    [InlineData("ADMIN")]
    [InlineData("AdMiN")]
    [InlineData("administrator")]
    [InlineData("superadmin")]
    [InlineData("sysadmin")]
    [InlineData("moderator")]
    [InlineData("webmaster")]
    [InlineData("official")]
    [InlineData("support")]
    [InlineData("staff")]
    [InlineData("owner")]
    [InlineData("root")]
    [InlineData("root123")]
    [InlineData("adm1n")]
    [InlineData("4dm1n")]
    [InlineData("ad_min")]
    [InlineData("ａｄｍｉｎ")]
    [InlineData("MyAdminAccount")]
    [InlineData("iamadmin")]
    [InlineData("mod2026")]
    [InlineData("mod")]
    public void Rejects_staff_impersonation_names(string name)
    {
        NicknamePolicy.Validate(name).Should().NotBeNull();
    }

    [Theory]
    [InlineData("星海旅人")]
    [InlineData("小源同学")]
    [InlineData("Alice")]
    [InlineData("badminton")]
    [InlineData("model")]
    [InlineData("rooted")]
    [InlineData("系统学习")]
    public void Allows_regular_nicknames(string name)
    {
        NicknamePolicy.Validate(name).Should().BeNull();
    }
}
