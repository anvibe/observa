import Capacitor
import CoreLocation

/// Asks for the location once, to about a kilometre. The web view's own way would ask a second time, in the name of "localhost".
@objc(PlacePlugin)
public class PlacePlugin: CAPPlugin, CAPBridgedPlugin, CLLocationManagerDelegate {
    public let identifier = "PlacePlugin"
    public let jsName = "Place"
    public let pluginMethods: [CAPPluginMethod] = [CAPPluginMethod(name: "now", returnType: CAPPluginReturnPromise)]

    private var manager: CLLocationManager?
    private var waiting: [CAPPluginCall] = []

    @objc func now(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            self.waiting.append(call)
            guard self.waiting.count == 1 else { return }
            let manager = CLLocationManager()
            manager.desiredAccuracy = kCLLocationAccuracyKilometer
            self.manager = manager
            manager.delegate = self // answers straight away with the current permission
        }
    }

    public func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
        guard !waiting.isEmpty else { return }
        switch manager.authorizationStatus {
        case .notDetermined: manager.requestWhenInUseAuthorization()
        case .authorizedWhenInUse, .authorizedAlways: manager.requestLocation()
        default: finish { $0.reject("The location was not shared") }
        }
    }

    public func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        guard let place = locations.last?.coordinate else { return }
        finish { $0.resolve(["latitude": place.latitude, "longitude": place.longitude]) }
    }

    public func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {
        finish { $0.reject(error.localizedDescription) }
    }

    private func finish(_ answer: (CAPPluginCall) -> Void) {
        waiting.forEach(answer)
        waiting = []
        manager = nil
    }
}
