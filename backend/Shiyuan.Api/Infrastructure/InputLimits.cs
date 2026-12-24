namespace Shiyuan.Api.Infrastructure;

/// <summary>
/// Central bounds for user-controlled text fields. Keep these values in sync
/// with the request contract MaxLength attributes and the database check
/// constraints added by the security-hardening migration.
/// </summary>
public static class InputLimits
{
    public const int Nickname = 32;
    public const int Email = 256;
    public const int Comment = 1000;
    public const int Question = 2000;
    public const int QuestionReply = 1000;
    public const int TicketSubject = 200;
    public const int TicketContent = 5000;
    public const int TicketMessage = 2000;
    public const int RefundReason = 500;
    public const int RefundDetail = 2000;
    public const int SearchKeyword = 64;
    public const int CaptchaScope = 32;
    public const int CaptchaAccount = 256;
    public const int AdminNote = 1000;
}
