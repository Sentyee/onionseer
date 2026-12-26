import { fireEvent } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { AppCard } from '@/src/core/ui/AppCard';
import { AppIconButton } from '@/src/core/ui/AppIconButton';
import { AppScreen } from '@/src/core/ui/AppScreen';
import { AppText } from '@/src/core/ui/AppText';
import { Badge } from '@/src/core/ui/Badge';
import { BottomNav } from '@/src/core/ui/BottomNav';
import { ExpiryCallout } from '@/src/core/ui/ExpiryCallout';
import { FormField } from '@/src/core/ui/FormField';
import { HeroHeader } from '@/src/core/ui/HeroHeader';
import { ListRow } from '@/src/core/ui/ListRow';
import { PillButton } from '@/src/core/ui/PillButton';
import { SelectablePill } from '@/src/core/ui/SelectablePill';
import { EmptyState, ErrorState, LoadingState, NoticeBanner } from '@/src/core/ui/StateViews';
import { renderWithProviders } from '../test-utils/render';

describe('AppText', () => {
  it('aplica la variante tipográfica y el color del tema', async () => {
    const { getByTestId } = await renderWithProviders(
      <AppText testID="text" variant="sectionTitle">
        Sección
      </AppText>,
    );
    const style = StyleSheet.flatten(getByTestId('text').props.style);

    expect(style.fontFamily).toBe('Figtree-ExtraBold');
    expect(style.fontSize).toBe(18);
    expect(style.color).toBe('#17261D');
  });

  it('permite forzar color', async () => {
    const { getByTestId } = await renderWithProviders(
      <AppText testID="text" color="#FFFFFF">
        Texto
      </AppText>,
    );
    expect(StyleSheet.flatten(getByTestId('text').props.style).color).toBe('#FFFFFF');
  });
});

describe('HeroHeader y AppScreen', () => {
  it('muestra título, subtítulo, acciones y contenido extra', async () => {
    const { getByText, getByTestId } = await renderWithProviders(
      <HeroHeader
        testID="header"
        title="Inventario"
        subtitle="Casa · 3 productos caducan pronto"
        actions={<AppText testID="header-action">Acción</AppText>}
      >
        <AppText testID="header-extra">Sync</AppText>
      </HeroHeader>,
    );

    expect(getByText('Inventario')).toBeTruthy();
    expect(getByText('Casa · 3 productos caducan pronto')).toBeTruthy();
    expect(getByTestId('header-action')).toBeTruthy();
    expect(getByTestId('header-extra')).toBeTruthy();
    const style = StyleSheet.flatten(getByTestId('header').props.style);
    expect(style.backgroundColor).toBe('#1F5C3A');
    expect(style.borderBottomLeftRadius).toBe(28);
  });

  it('coloca las acciones en una fila propia cuando actionsBelow está activo', async () => {
    const { getByTestId, getByText } = await renderWithProviders(
      <HeroHeader
        testID="stacked-header"
        title="Inventario"
        actionsBelow
        actions={<AppText testID="stacked-action">Acción</AppText>}
      >
        <AppText testID="stacked-subtitle">Casa</AppText>
      </HeroHeader>,
    );

    expect(getByText('Inventario')).toBeTruthy();
    expect(getByTestId('stacked-subtitle')).toBeTruthy();
    expect(getByTestId('stacked-action')).toBeTruthy();
    expect(getByTestId('hero-actions-below')).toBeTruthy();
  });

  it('monta cabecera y contenido en AppScreen', async () => {
    const { getByTestId, getByText } = await renderWithProviders(
      <AppScreen
        testID="screen-scroll"
        header={<HeroHeader testID="screen-header" title="Compra" />}
        dock={<AppText testID="screen-dock">Acciones</AppText>}
        bottomNav={<AppText testID="screen-nav">Nav</AppText>}
      >
        <AppText>Contenido</AppText>
      </AppScreen>,
    );

    expect(getByTestId('screen-scroll')).toBeTruthy();
    expect(getByTestId('screen-header')).toBeTruthy();
    expect(getByText('Compra')).toBeTruthy();
    expect(getByText('Contenido')).toBeTruthy();
    expect(getByTestId('screen-dock')).toBeTruthy();
    expect(getByTestId('screen-nav')).toBeTruthy();
  });
});

describe('PillButton', () => {
  it('pulsa y respeta deshabilitado', async () => {
    const onPress = jest.fn();
    const { getByTestId, getByText } = await renderWithProviders(
      <>
        <PillButton testID="btn" onPress={onPress}>
          Escanear
        </PillButton>
        <PillButton testID="btn-disabled" onPress={onPress} disabled>
          Guardar
        </PillButton>
      </>,
    );

    await fireEvent.press(getByTestId('btn'));
    await fireEvent.press(getByTestId('btn-disabled'));
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(getByText('Escanear')).toBeTruthy();
    expect(getByText('Guardar')).toBeTruthy();
  });
});

describe('SelectablePill', () => {
  it('anuncia selección y dispara onPress', async () => {
    const onPress = jest.fn();
    const { getByTestId } = await renderWithProviders(
      <SelectablePill testID="pill" label="Nevera" selected onPress={onPress} />,
    );

    expect(getByTestId('pill').props.accessibilityState).toEqual({
      selected: true,
      disabled: false,
    });
    await fireEvent.press(getByTestId('pill'));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('no dispara onPress si está deshabilitado', async () => {
    const onPress = jest.fn();
    const { getByTestId } = await renderWithProviders(
      <SelectablePill testID="pill" label="Nevera" selected={false} disabled onPress={onPress} />,
    );

    await fireEvent.press(getByTestId('pill'));
    expect(onPress).not.toHaveBeenCalled();
    expect(getByTestId('pill').props.accessibilityState).toEqual({
      selected: false,
      disabled: true,
    });
  });
});

describe('Badge', () => {
  it.each([
    ['success', '#DDEFD6'],
    ['warning', '#FFE3C2'],
    ['danger', '#B93815'],
    ['neutral', '#E2EBDD'],
  ] as const)('aplica el fondo del tono %s', async (tone, backgroundColor) => {
    const { getByTestId, getByText } = await renderWithProviders(
      <Badge testID="badge" tone={tone} label="Hoy" />,
    );
    expect(StyleSheet.flatten(getByTestId('badge').props.style).backgroundColor).toBe(
      backgroundColor,
    );
    expect(getByText('Hoy')).toBeTruthy();
  });
});

describe('AppCard y ListRow', () => {
  it('renderiza una tarjeta con superficie y padding', async () => {
    const { getByTestId, getByText } = await renderWithProviders(
      <AppCard testID="card">
        <AppText>Contenido</AppText>
      </AppCard>,
    );
    const style = StyleSheet.flatten(getByTestId('card').props.style);
    expect(style.backgroundColor).toBe('#FFFFFF');
    expect(style.borderRadius).toBe(16);
    expect(style.padding).toBe(16);
    expect(getByText('Contenido')).toBeTruthy();
  });

  it('muestra fila con título, detalle, accesorios y pulsación', async () => {
    const onPress = jest.fn();
    const { getByTestId, getByText } = await renderWithProviders(
      <ListRow
        testID="row"
        title="Yogur natural"
        subtitle="4 unidades"
        left={<AppText testID="row-left">Check</AppText>}
        right={<AppText testID="row-right">Hoy</AppText>}
        onPress={onPress}
      />,
    );

    expect(getByText('Yogur natural')).toBeTruthy();
    expect(getByText('4 unidades')).toBeTruthy();
    expect(getByTestId('row-left')).toBeTruthy();
    expect(getByTestId('row-right')).toBeTruthy();
    await fireEvent.press(getByTestId('row'));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('expone etiqueta accesible en filas no pulsables', async () => {
    const { getByTestId } = await renderWithProviders(
      <ListRow
        testID="row-static"
        title="Manzana"
        subtitle="Fruta · 0,5 ud"
        accessibilityLabel="Manzana, Fruta · 0,5 ud, 0,45 €"
      />,
    );

    expect(getByTestId('row-static').props.accessible).toBe(true);
    expect(getByTestId('row-static').props.accessibilityLabel).toBe(
      'Manzana, Fruta · 0,5 ud, 0,45 €',
    );
  });
});

describe('AppIconButton', () => {
  it('mantiene objetivo táctil de 48 dp, etiqueta y pulsación', async () => {
    const onPress = jest.fn();
    const { getByTestId } = await renderWithProviders(
      <AppIconButton
        testID="icon-button"
        icon="arrow-left"
        accessibilityLabel="Volver"
        onPress={onPress}
      />,
    );

    const container = StyleSheet.flatten(
      getByTestId('icon-button-container-outer-layer').props.style,
    );
    expect(container.width).toBe(48);
    expect(container.height).toBe(48);
    expect(getByTestId('icon-button').props.accessibilityLabel).toBe('Volver');
    await fireEvent.press(getByTestId('icon-button'));
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});

describe('FormField', () => {
  it('muestra label, ayuda y cambios de texto', async () => {
    const onChangeText = jest.fn();
    const { getByText, getByTestId } = await renderWithProviders(
      <FormField
        testID="name-input"
        helperTestID="name-helper"
        label="Nombre"
        value="Yogur"
        helperText="Escribe el nombre del producto"
        onChangeText={onChangeText}
      />,
    );

    expect(getByText('Nombre')).toBeTruthy();
    expect(getByTestId('name-helper')).toBeTruthy();
    await fireEvent.changeText(getByTestId('name-input'), 'Yogur natural');
    expect(onChangeText).toHaveBeenCalledWith('Yogur natural');
  });

  it('prioriza el error sobre la ayuda', async () => {
    const { getByTestId, queryByTestId, getByText } = await renderWithProviders(
      <FormField
        testID="name-input"
        label="Nombre"
        errorText="El nombre es obligatorio"
        errorTestID="name-error"
        helperText="Ayuda"
        helperTestID="name-helper"
        value=""
      />,
    );

    expect(getByTestId('name-error')).toBeTruthy();
    expect(getByTestId('name-error').props.accessibilityRole).toBe('alert');
    expect(getByTestId('name-error').props.accessibilityLiveRegion).toBe('polite');
    expect(getByText('El nombre es obligatorio')).toBeTruthy();
    expect(queryByTestId('name-helper')).toBeNull();
  });
});

describe('ExpiryCallout', () => {
  it.each([
    ['success', '#DDEFD6'],
    ['warning', '#FFE3C2'],
    ['danger', '#B93815'],
  ] as const)('pinta el tono %s', async (tone, backgroundColor) => {
    const { getByTestId, getByText } = await renderWithProviders(
      <ExpiryCallout
        testID="callout"
        tone={tone}
        heading="Caducidad estimada"
        dateLabel="6 de enero"
        helper="En 14 días. Cámbiala si el envase dice otra."
      />,
    );

    expect(StyleSheet.flatten(getByTestId('callout').props.style).backgroundColor).toBe(
      backgroundColor,
    );
    expect(getByText('Caducidad estimada')).toBeTruthy();
    expect(getByText('6 de enero')).toBeTruthy();
    expect(getByText('En 14 días. Cámbiala si el envase dice otra.')).toBeTruthy();
  });
});

describe('StateViews', () => {
  it('pinta bandas de aviso con su tono', async () => {
    const { getByTestId, getByText } = await renderWithProviders(
      <NoticeBanner testID="banner" tone="danger" message="Sin conexión" />,
    );
    expect(getByTestId('banner').props.accessibilityRole).toBe('alert');
    expect(getByTestId('banner').props.accessibilityLiveRegion).toBe('assertive');
    expect(getByText('Sin conexión')).toBeTruthy();
    expect(StyleSheet.flatten(getByTestId('banner').props.style).backgroundColor).toBe('#B93815');
  });

  it('muestra estado vacío con acción', async () => {
    const onAction = jest.fn();
    const { getByText, getByTestId } = await renderWithProviders(
      <EmptyState
        testID="empty"
        title="No hay nada aquí todavía"
        description="Añade tu primer lote"
        actionLabel="Añadir"
        actionTestID="empty-action"
        onAction={onAction}
      />,
    );

    expect(getByText('No hay nada aquí todavía')).toBeTruthy();
    expect(getByText('Añade tu primer lote')).toBeTruthy();
    await fireEvent.press(getByTestId('empty-action'));
    expect(onAction).toHaveBeenCalledTimes(1);
  });

  it('muestra carga y error con reintento', async () => {
    const onRetry = jest.fn();
    const { getByTestId, getByText } = await renderWithProviders(
      <>
        <LoadingState testID="loading" label="Cargando" />
        <ErrorState
          testID="error"
          message="No se pudo cargar"
          retryLabel="Reintentar"
          retryTestID="retry"
          onRetry={onRetry}
        />
      </>,
    );

    expect(getByTestId('loading')).toBeTruthy();
    expect(getByTestId('loading').props.accessibilityRole).toBe('progressbar');
    expect(getByText('Cargando')).toBeTruthy();
    expect(getByTestId('error').props.accessibilityRole).toBe('alert');
    expect(getByTestId('error').props.accessibilityLiveRegion).toBe('assertive');
    expect(getByText('No se pudo cargar')).toBeTruthy();
    await fireEvent.press(getByTestId('retry'));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});

describe('BottomNav', () => {
  it('muestra pestañas, marca la activa y navega', async () => {
    const onInventory = jest.fn();
    const onShopping = jest.fn();
    const { getByTestId, getByText } = await renderWithProviders(
      <BottomNav
        testID="bottom-nav"
        items={[
          {
            key: 'inventory',
            label: 'Inventario',
            active: true,
            onPress: onInventory,
            testID: 'nav-inventory',
          },
          {
            key: 'shopping',
            label: 'Compra',
            active: false,
            onPress: onShopping,
            testID: 'nav-shopping',
          },
        ]}
      />,
    );

    expect(getByTestId('bottom-nav').props.accessibilityRole).toBe('tablist');
    expect(getByText('Inventario')).toBeTruthy();
    expect(getByTestId('nav-inventory').props.accessibilityState).toEqual({
      selected: true,
      disabled: false,
    });
    expect(getByTestId('nav-shopping').props.accessibilityState).toEqual({
      selected: false,
      disabled: false,
    });
    await fireEvent.press(getByTestId('nav-shopping'));
    expect(onShopping).toHaveBeenCalledTimes(1);
    expect(onInventory).not.toHaveBeenCalled();
  });
});
