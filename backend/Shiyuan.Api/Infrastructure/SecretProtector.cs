using System.Security.Cryptography;
using System.Text;

namespace Shiyuan.Api.Infrastructure;

/// <summary>
/// Encrypts small secrets at rest (SMTP passwords, relay API tokens) with
/// AES-256-GCM. Values written before this class existed remain readable and
/// are upgraded by the startup migration.
/// </summary>
public sealed class SecretProtector
{
    private const string Prefix = "enc:v1:";
    private readonly byte[] _primaryKey;
    private readonly IReadOnlyList<byte[]> _decryptionKeys;

    public SecretProtector(IConfiguration configuration)
    {
        var primaryMaterial = configuration["Security:SecretEncryptionKey"];
        if (string.IsNullOrWhiteSpace(primaryMaterial))
        {
            primaryMaterial = configuration["Jwt:Key"];
        }
        if (string.IsNullOrWhiteSpace(primaryMaterial))
        {
            throw new InvalidOperationException("Security:SecretEncryptionKey or Jwt:Key must be configured.");
        }

        _primaryKey = Derive(primaryMaterial);
        var keys = new List<byte[]> { _primaryKey };
        var seen = new HashSet<string>(StringComparer.Ordinal) { Convert.ToBase64String(_primaryKey) };

        AddKey(keys, seen, configuration["Jwt:Key"]);
        AddKey(keys, seen, configuration["Security:SecretEncryptionKeyPrevious"]);
        _decryptionKeys = keys;
    }

    public string Protect(string? value)
    {
        if (string.IsNullOrEmpty(value) || IsProtected(value))
        {
            return value ?? string.Empty;
        }

        return Encrypt(value, _primaryKey);
    }

    /// <summary>
    /// Re-encrypts a value under the current primary key when it was written by
    /// an older key. Values already protected by the primary key are unchanged.
    /// </summary>
    public string RotateIfNeeded(string? value)
    {
        if (string.IsNullOrEmpty(value) || !IsProtected(value))
        {
            return Protect(value);
        }

        if (TryDecrypt(value, _primaryKey, out _))
        {
            return value;
        }

        foreach (var key in _decryptionKeys.Skip(1))
        {
            if (TryDecrypt(value, key, out var plaintext))
            {
                return Encrypt(plaintext, _primaryKey);
            }
        }

        throw new InvalidOperationException("邮件中继凭据解密失败，请检查加密密钥配置。");
    }

    public string Unprotect(string? value)
    {
        if (string.IsNullOrEmpty(value) || !IsProtected(value))
        {
            return value ?? string.Empty;
        }

        if (TryDecrypt(value, _primaryKey, out var plaintext))
        {
            return plaintext;
        }

        foreach (var key in _decryptionKeys.Skip(1))
        {
            if (TryDecrypt(value, key, out plaintext))
            {
                return plaintext;
            }
        }

        throw new InvalidOperationException("邮件中继凭据解密失败，请检查 Security:SecretEncryptionKey 是否与加密时一致。");
    }

    public bool IsProtected(string? value)
        => value?.StartsWith(Prefix, StringComparison.Ordinal) == true;

    private static byte[] Derive(string material)
        => SHA256.HashData(Encoding.UTF8.GetBytes(material));

    private static void AddKey(ICollection<byte[]> keys, ISet<string> seen, string? material)
    {
        if (string.IsNullOrWhiteSpace(material)) return;
        foreach (var candidate in material.Split([';', '\n', '\r'], StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries))
        {
            var key = Derive(candidate);
            if (seen.Add(Convert.ToBase64String(key)))
            {
                keys.Add(key);
            }
        }
    }

    private static string Encrypt(string value, byte[] key)
    {
        var plaintext = Encoding.UTF8.GetBytes(value);
        var nonce = RandomNumberGenerator.GetBytes(12);
        var ciphertext = new byte[plaintext.Length];
        var tag = new byte[16];
        using (var aes = new AesGcm(key, 16))
        {
            aes.Encrypt(nonce, plaintext, ciphertext, tag);
        }

        var payload = new byte[nonce.Length + ciphertext.Length + tag.Length];
        Buffer.BlockCopy(nonce, 0, payload, 0, nonce.Length);
        Buffer.BlockCopy(ciphertext, 0, payload, nonce.Length, ciphertext.Length);
        Buffer.BlockCopy(tag, 0, payload, nonce.Length + ciphertext.Length, tag.Length);
        return Prefix + Convert.ToBase64String(payload);
    }

    private static bool TryDecrypt(string value, byte[] key, out string plaintext)
    {
        plaintext = string.Empty;
        try
        {
            var payload = Convert.FromBase64String(value[Prefix.Length..]);
            if (payload.Length < 28)
            {
                return false;
            }

            var nonce = payload.AsSpan(0, 12);
            var tag = payload.AsSpan(payload.Length - 16, 16);
            var ciphertext = payload.AsSpan(12, payload.Length - 28);
            var output = new byte[ciphertext.Length];
            using (var aes = new AesGcm(key, 16))
            {
                aes.Decrypt(nonce, ciphertext, tag, output);
            }
            plaintext = Encoding.UTF8.GetString(output);
            return true;
        }
        catch (Exception exception) when (exception is FormatException or CryptographicException)
        {
            return false;
        }
    }
}
