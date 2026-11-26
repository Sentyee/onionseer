import { render } from '@testing-library/react-native';
import { Text } from 'react-native';

describe('arranque de la app', () => {
  it('renderiza un componente nativo básico', async () => {
    const { getByText } = await render(<Text>Onionseer</Text>);

    expect(getByText('Onionseer')).toBeTruthy();
  });
});
