import { Component, type ReactNode } from "react";
import { campusStreets } from "@/lib/campusMap";

export function CampusMapPreview({ failed = false }: { failed?: boolean }) {
  return (
    <div className="map-preview">
      <img src={campusStreets} alt="Street overview of MUET in Jamshoro" />
      <div className="map-notice" role="status">
        {failed
          ? (
            <>
              Campus overview · Interactive map unavailable.{" "}
              <button onClick={() => window.location.reload()}>Reload</button>
            </>
          )
          : "Loading interactive map…"}
      </div>
      <a
        className="map-credit"
        href="https://www.openstreetmap.org/copyright"
        target="_blank"
        rel="noreferrer"
      >
        © OpenStreetMap contributors
      </a>
    </div>
  );
}

export class MapBoundary
  extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed
      ? <CampusMapPreview failed />
      : this.props.children;
  }
}
