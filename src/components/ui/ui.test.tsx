import { useState } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { rotas } from '@/app/App';
import type { Centavos } from '@/lib/dinheiro';
import { CampoMoeda } from './Campo';
import { ProvedorFeedback, useConfirmar } from './Feedback';

describe('CampoMoeda', () => {
  function Teste() {
    const [valor, setValor] = useState<Centavos | null>(null);
    return (
      <>
        <CampoMoeda rotulo="Valor" valor={valor} aoMudar={setValor} />
        <output>{valor === null ? 'vazio' : valor}</output>
      </>
    );
  }

  it('digitação entra pelos centavos e o valor é exposto em centavos', async () => {
    render(<Teste />);
    const campo = screen.getByLabelText('Valor');
    await userEvent.type(campo, '150050');
    expect(campo).toHaveValue('1.500,50');
    expect(screen.getByText('150050')).toBeInTheDocument();
  });
});

describe('useConfirmar', () => {
  function Teste() {
    const confirmar = useConfirmar();
    const [resposta, setResposta] = useState('nenhuma');
    return (
      <>
        <button onClick={async () => setResposta(String(await confirmar({ titulo: 'Excluir?', mensagem: 'Tem certeza?' })))}>abrir</button>
        <p>resposta: {resposta}</p>
      </>
    );
  }

  it('substitui o confirm() nativo e devolve a escolha', async () => {
    render(
      <ProvedorFeedback>
        <Teste />
      </ProvedorFeedback>,
    );
    await userEvent.click(screen.getByText('abrir'));
    expect(screen.getByText('Tem certeza?')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Confirmar' }));
    expect(screen.getByText('resposta: true')).toBeInTheDocument();
  });
});

describe('roteamento', () => {
  it('cada módulo tem URL própria e rota desconhecida mostra 404', () => {
    const roteador = createMemoryRouter(rotas, { initialEntries: ['/emprestimos'] });
    const { unmount } = render(
      <ProvedorFeedback>
        <RouterProvider router={roteador} />
      </ProvedorFeedback>,
    );
    expect(screen.getByRole('heading', { level: 1, name: 'Empréstimos' })).toBeInTheDocument();
    unmount();

    render(
      <ProvedorFeedback>
        <RouterProvider router={createMemoryRouter(rotas, { initialEntries: ['/nao-existe'] })} />
      </ProvedorFeedback>,
    );
    expect(screen.getByText('Página não encontrada')).toBeInTheDocument();
  });
});
