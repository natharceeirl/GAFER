import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { SelectorArchivo } from './SelectorArchivo';

const pdf = new File(['%PDF'], 'licencia.pdf', { type: 'application/pdf' });

describe('SelectorArchivo', () => {
  it('sin archivo ofrece «Elegir archivo» y dice que no hay archivo cargado', () => {
    render(<label htmlFor="a">Licencia</label>);
    render(<SelectorArchivo id="a" accept="application/pdf" tieneArchivo={false} onElegir={vi.fn()} />);
    expect(screen.getByText('Elegir archivo')).toBeInTheDocument();
    expect(screen.getByText('Sin archivo cargado')).toBeInTheDocument();
    expect(screen.queryByText(/Ningún archivo seleccionado/)).not.toBeInTheDocument();
  });

  it('con un archivo guardado ofrece «Reemplazar», muestra su nombre y la vista previa', () => {
    render(
      <SelectorArchivo
        id="a"
        accept="application/pdf"
        tieneArchivo
        nombreActual="resolucion-sanitaria.pdf"
        onElegir={vi.fn()}
        vistaPrevia={<p>vista previa</p>}
      />,
    );
    expect(screen.getByText('Reemplazar')).toBeInTheDocument();
    expect(screen.getByText('resolucion-sanitaria.pdf')).toBeInTheDocument();
    expect(screen.getByText('vista previa')).toBeInTheDocument();
  });

  it('entrega el archivo elegido y deja el control listo para elegir el mismo otra vez', () => {
    const onElegir = vi.fn();
    render(
      <>
        <label htmlFor="a">Licencia</label>
        <SelectorArchivo id="a" accept="application/pdf" tieneArchivo={false} onElegir={onElegir} />
      </>,
    );
    const control = screen.getByLabelText('Licencia') as HTMLInputElement;
    expect(control).toHaveAttribute('type', 'file');
    fireEvent.change(control, { target: { files: [pdf] } });
    expect(onElegir).toHaveBeenCalledWith(pdf);
  });

  it('el botón visible abre el selector del sistema', () => {
    render(<SelectorArchivo id="a" accept="image/png" tieneArchivo={false} onElegir={vi.fn()} aria-label="Imagen" />);
    const control = screen.getByLabelText('Imagen') as HTMLInputElement;
    const clic = vi.spyOn(control, 'click');
    fireEvent.click(screen.getByText('Elegir archivo'));
    expect(clic).toHaveBeenCalled();
  });

  it('deshabilitado no deja elegir', () => {
    render(<SelectorArchivo id="a" accept="image/png" tieneArchivo onElegir={vi.fn()} aria-label="Imagen" disabled />);
    expect(screen.getByLabelText('Imagen')).toBeDisabled();
    expect(screen.getByText('Reemplazar').closest('button')).toBeDisabled();
  });
});
