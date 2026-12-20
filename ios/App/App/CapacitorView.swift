import SwiftUI
import Capacitor

public struct CapacitorView: UIViewControllerRepresentable {
    public func makeUIViewController(context: Context) -> CAPBridgeViewController {
        ObservaViewController()
    }

    public func updateUIViewController(_ vc: CAPBridgeViewController, context: Context) {}
}

class ObservaViewController: CAPBridgeViewController {
    private var cover: UIView?

    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(StorePlugin())
        bridge?.registerPluginInstance(PlacePlugin())
    }

    // Keep the launch screen up until the web side has drawn the same ring, so nothing blinks
    override func viewDidLoad() {
        super.viewDidLoad()
        guard let launch = UIStoryboard(name: "LaunchScreen", bundle: nil).instantiateInitialViewController()?.view else { return }
        launch.frame = view.bounds
        launch.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        view.addSubview(launch)
        cover = launch
        DispatchQueue.main.asyncAfter(deadline: .now() + 6) { [weak self] in self?.uncover() }
    }

    func uncover() {
        cover?.removeFromSuperview()
        cover = nil
    }
}
