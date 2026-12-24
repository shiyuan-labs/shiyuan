using FluentAssertions;
using Shiyuan.Api.Infrastructure;

namespace Shiyuan.Api.Tests;

public sealed class PasswordPolicyTests
{
    [Theory]
    [InlineData("Demo123!")]
    [InlineData("Admin123!")]
    [InlineData("a1!aaaaa")]
    public void ValidPasswords_ShouldPass(string password)
    {
        PasswordPolicy.Validate(password).Should().BeNull();
    }

    [Theory]
    [InlineData("1234567", "密码至少 8 位")]
    [InlineData("abcdefgh", "密码必须包含数字")]
    [InlineData("12345678", "密码必须包含英文字母")]
    [InlineData("Abcdef12", "密码必须包含常用标点符号")]
    public void WeakPasswords_ShouldReturnSpecificError(string password, string error)
    {
        PasswordPolicy.Validate(password).Should().Be(error);
    }

    [Fact]
    public void TooLongPassword_ShouldBeRejected()
    {
        PasswordPolicy.Validate(new string('a', 129) + "1!").Should().Be("密码不能超过 128 位");
    }
}
