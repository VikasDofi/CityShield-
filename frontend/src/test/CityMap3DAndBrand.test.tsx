import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { CityShieldLogo } from '@/components/brand/CityShieldLogo';
import { LocationSearch } from '@/components/forms/LocationSelector';
import { CityMap3D } from '@/components/maps/CityMap3D';
import { DEFAULT_BENGALURU } from '@/utils/formatters';

describe('Custom Living City Mark Logo, LocationSearch & MapLibre CityMap3D Fallback', () => {
  it('renders CityShieldLogo custom SVG mark consistently across variants', () => {
    const { rerender } = render(<CityShieldLogo variant="full" animated={false} />);
    expect(
      screen.getByRole('img', { name: /CityShield AI Living City Mark/i })
    ).toBeInTheDocument();
    expect(screen.getByText('CITYSHIELD AI')).toBeInTheDocument();

    rerender(<CityShieldLogo variant="compact" animated={false} />);
    expect(screen.queryByText('CITYSHIELD AI')).not.toBeInTheDocument();
  });

  it('renders non-3D coordinate fallback with real coordinates and OpenFreeMap attribution when WebGL is absent', () => {
    render(
      <CityMap3D
        markers={[
          {
            location: DEFAULT_BENGALURU,
            subtitle: 'Temp: 26.7 °C • CAMS PM2.5: 4.9 µg/m³',
          },
        ]}
      />
    );

    expect(
      screen.getByText(/WebGL unavailable — 2D Coordinate View/i)
    ).toBeInTheDocument();
    expect(
      screen.getAllByText(/Bengaluru, Karnataka, India/i).length
    ).toBeGreaterThan(0);
    expect(screen.getAllByText(/12\.9716, 77\.5946/i).length).toBeGreaterThan(0);
    expect(
      screen.getByText(/OpenFreeMap \/ © OpenStreetMap contributors/i)
    ).toBeInTheDocument();
  });

  it('displays a neutral informational message when browser geolocation is turned off', async () => {
    const user = userEvent.setup();
    const mockGeolocation = {
      getCurrentPosition: vi.fn((_ok, err) => {
        err({ code: 1, message: 'User denied Geolocation' });
      }),
    };
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: mockGeolocation,
    });

    render(
      <LocationSearch
        selectedLocation={DEFAULT_BENGALURU}
        onSelect={vi.fn()}
      />
    );

    await user.click(screen.getByRole('button', { name: /My Location/i }));
    await waitFor(() => {
      expect(
        screen.getByText(
          /Location access is turned off\. You can still explore any city using search\./i
        )
      ).toBeInTheDocument();
    });
  });
});
