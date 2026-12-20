import Capacitor
import StoreKit
import UIKit

/// The one purchase in the app: the flights to the Moon and Mars, paid once.
/// Apple keeps the record, so nothing is stored here and it also works without a connection.
@objc(StorePlugin)
public class StorePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "StorePlugin"
    public let jsName = "Store"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "status", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "buy", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "restore", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "drawn", returnType: CAPPluginReturnPromise)
    ]

    static let product = "com.anvibe.observa.flights"
    private var updates: Task<Void, Never>?

    override public func load() {
        // Purchases approved later by a parent, made on another device, or refunded
        updates = Task { [weak self] in
            for await result in Transaction.updates {
                if case .verified(let transaction) = result { await transaction.finish() }
                let owned = await Self.owned()
                self?.notifyListeners("change", data: ["owned": owned])
            }
        }
    }

    deinit { updates?.cancel() }

    static func owned() async -> Bool {
        for await result in Transaction.currentEntitlements {
            if case .verified(let transaction) = result, transaction.productID == product, transaction.revocationDate == nil { return true }
        }
        return false
    }

    @objc func status(_ call: CAPPluginCall) {
        Task {
            let owned = await Self.owned()
            let price = owned ? nil : try? await Product.products(for: [Self.product]).first?.displayPrice
            call.resolve(["owned": owned, "price": price ?? ""])
        }
    }

    @objc func buy(_ call: CAPPluginCall) {
        Task { @MainActor in
            do {
                guard let product = try await Product.products(for: [Self.product]).first else {
                    call.reject("The product is not available")
                    return
                }
                switch try await product.purchase() {
                case .success(.verified(let transaction)):
                    await transaction.finish()
                    call.resolve(["state": "owned"])
                case .pending:
                    call.resolve(["state": "pending"])
                case .userCancelled:
                    call.resolve(["state": "cancelled"])
                default:
                    call.reject("The purchase could not be verified")
                }
            } catch {
                call.reject(error.localizedDescription)
            }
        }
    }

    @objc func restore(_ call: CAPPluginCall) {
        Task {
            do {
                if await !Self.owned() { try await AppStore.sync() }
                call.resolve(["owned": await Self.owned()])
            } catch StoreKitError.userCancelled {
                call.resolve(["owned": false, "cancelled": true])
            } catch {
                call.reject(error.localizedDescription)
            }
        }
    }

    /// The web side has drawn its first picture, so the launch screen can go
    @objc func drawn(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            (self.bridge?.viewController as? ObservaViewController)?.uncover()
            call.resolve()
        }
    }
}
