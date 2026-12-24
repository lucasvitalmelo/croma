use crate::config::{Channel, Device};

pub const LAST: u32 = 512;

#[derive(Debug, PartialEq)]
pub enum PatchError {
    NoChannels,
    BadOutput,
    OutOfRange,
    Conflict { label: String, from: u16, to: u32 },
}

/// Confere se `candidate` cabe na saída sem usar canais de outro dispositivo.
/// O próprio dispositivo, pelo id, é ignorado, para servir também na edição.
pub fn check(devices: &[Device], candidate: &Device) -> Result<(), PatchError> {
    if candidate.channels.is_empty() {
        return Err(PatchError::NoChannels);
    }
    if !(1..=2).contains(&candidate.output) {
        return Err(PatchError::BadOutput);
    }
    if candidate.address < 1 || candidate.last_channel() > LAST {
        return Err(PatchError::OutOfRange);
    }
    let conflict = devices.iter().find(|d| {
        d.id != candidate.id
            && d.output == candidate.output
            && !d.channels.is_empty()
            && candidate.address as u32 <= d.last_channel()
            && d.address as u32 <= candidate.last_channel()
    });
    match conflict {
        Some(d) => Err(PatchError::Conflict {
            label: d.label.clone(),
            from: d.address,
            to: d.last_channel(),
        }),
        None => Ok(()),
    }
}

/// Primeiro endereço com `size` canais livres em sequência.
pub fn next_free(devices: &[Device], output: u8, size: usize) -> Option<u16> {
    if size == 0 || size > LAST as usize {
        return None;
    }
    let mut used = [false; LAST as usize + 1];
    for d in devices
        .iter()
        .filter(|d| d.output == output && !d.channels.is_empty())
    {
        for channel in d.address as u32..=d.last_channel().min(LAST) {
            used[channel as usize] = true;
        }
    }
    (1..=LAST as usize + 1 - size)
        .find(|&start| !used[start..start + size].contains(&true))
        .map(|start| start as u16)
}

/// Verdadeiro se mudar a intensidade altera algum canal.
pub fn level_has_effect(channels: &[Channel]) -> bool {
    channels.iter().any(|c| {
        matches!(
            c,
            Channel::Dimmer
                | Channel::Red
                | Channel::Green
                | Channel::Blue
                | Channel::White
                | Channel::Warm
                | Channel::Cold
                | Channel::Smoke
        )
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::config::Kind;

    fn device(id: &str, output: u8, address: u16, size: usize) -> Device {
        Device {
            id: id.into(),
            kind: Kind::Par,
            label: id.to_uppercase(),
            output,
            address,
            channels: vec![Channel::Dimmer; size],
        }
    }

    #[test]
    fn aceita_vizinhos_e_a_outra_saida() {
        let devices = [device("a", 1, 8, 7)];
        assert_eq!(check(&devices, &device("b", 1, 1, 7)), Ok(()));
        assert_eq!(check(&devices, &device("b", 1, 15, 7)), Ok(()));
        assert_eq!(check(&devices, &device("b", 2, 8, 7)), Ok(()));
    }

    #[test]
    fn aponta_o_dispositivo_em_conflito() {
        let devices = [device("a", 1, 8, 7)];
        assert_eq!(
            check(&devices, &device("b", 1, 14, 1)),
            Err(PatchError::Conflict {
                label: "A".into(),
                from: 8,
                to: 14
            })
        );
    }

    #[test]
    fn editar_nao_conflita_consigo_mesmo() {
        let devices = [device("a", 1, 8, 7)];
        assert_eq!(check(&devices, &device("a", 1, 10, 7)), Ok(()));
    }

    #[test]
    fn respeita_os_limites() {
        assert_eq!(check(&[], &device("a", 1, 512, 1)), Ok(()));
        assert_eq!(
            check(&[], &device("a", 1, 512, 2)),
            Err(PatchError::OutOfRange)
        );
        assert_eq!(
            check(&[], &device("a", 1, 0, 1)),
            Err(PatchError::OutOfRange)
        );
        assert_eq!(
            check(&[], &device("a", 3, 1, 1)),
            Err(PatchError::BadOutput)
        );
        assert_eq!(
            check(&[], &device("a", 1, 1, 0)),
            Err(PatchError::NoChannels)
        );
    }

    #[test]
    fn encontra_o_proximo_endereco_livre() {
        let devices = [device("a", 1, 1, 7), device("b", 1, 10, 7)];
        assert_eq!(next_free(&devices, 1, 2), Some(8));
        assert_eq!(next_free(&devices, 1, 3), Some(17));
        assert_eq!(next_free(&devices, 2, 7), Some(1));
        assert_eq!(next_free(&[device("a", 1, 1, 512)], 1, 1), None);
    }

    #[test]
    fn avisa_quando_a_intensidade_nao_tem_efeito() {
        assert!(!level_has_effect(&[Channel::Fixed { value: 0 }]));
        assert!(level_has_effect(&[Channel::Warm, Channel::Cold]));
    }
}
