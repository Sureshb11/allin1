import Foundation
import Security

/// The channel's stream key is a password: it lives in the Keychain, readable
/// only while the phone is unlocked and never synced to iCloud or backups of
/// other devices.
@objc(LLKeychain)
public final class LLKeychain: NSObject {
    private static let service = "com.local.legends.streamkey"

    private static func query(_ account: String) -> [String: Any] {
        [kSecClass as String: kSecClassGenericPassword,
         kSecAttrService as String: service,
         kSecAttrAccount as String: account]
    }

    @objc public static func save(_ value: String, account: String) -> Bool {
        let data = Data(value.utf8)
        SecItemDelete(query(account) as CFDictionary)
        var add = query(account)
        add[kSecValueData as String] = data
        add[kSecAttrAccessible as String] = kSecAttrAccessibleWhenUnlockedThisDeviceOnly
        return SecItemAdd(add as CFDictionary, nil) == errSecSuccess
    }

    @objc public static func load(_ account: String) -> String? {
        var q = query(account)
        q[kSecReturnData as String] = true
        q[kSecMatchLimit as String] = kSecMatchLimitOne
        var out: AnyObject?
        guard SecItemCopyMatching(q as CFDictionary, &out) == errSecSuccess, let data = out as? Data else { return nil }
        return String(data: data, encoding: .utf8)
    }

    @objc public static func clear(_ account: String) {
        SecItemDelete(query(account) as CFDictionary)
    }
}
