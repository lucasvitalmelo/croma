/// Canal, de 0 a 511, e valor.
pub type Pair = (usize, u8);

pub fn channel(text: &str) -> Result<usize, String> {
    match text.trim().parse() {
        Ok(number @ 1..=512) => Ok(number - 1),
        _ => Err(format!("o canal vai de 1 a 512, e não {text}")),
    }
}

/// Lê `1=255,5=40`.
pub fn pairs(text: &str) -> Result<Vec<Pair>, String> {
    text.split(',')
        .map(|item| {
            let (number, value) = item
                .split_once('=')
                .ok_or_else(|| format!("use canal=valor, como 1=255, e não {item}"))?;
            let value = value
                .trim()
                .parse()
                .map_err(|_| format!("o valor vai de 0 a 255, e não {value}"))?;
            Ok((channel(number)?, value))
        })
        .collect()
}

/// Tira `--nome valor` da lista e devolve o valor.
pub fn take_option(args: &mut Vec<String>, name: &str) -> Result<Option<String>, String> {
    let Some(index) = args.iter().position(|a| a == name) else {
        return Ok(None);
    };
    if index + 1 >= args.len() {
        return Err(format!("falta o valor de {name}"));
    }
    args.remove(index);
    Ok(Some(args.remove(index)))
}

/// Tira `--nome` da lista e diz se ele estava lá.
pub fn take_flag(args: &mut Vec<String>, name: &str) -> bool {
    let before = args.len();
    args.retain(|a| a != name);
    args.len() != before
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn le_varios_canais() {
        assert_eq!(pairs("1=255,512=0"), Ok(vec![(0, 255), (511, 0)]));
    }

    #[test]
    fn recusa_canal_e_valor_invalidos() {
        for text in ["0=1", "513=1", "1=256", "1", "a=1", ""] {
            assert!(pairs(text).is_err(), "{text}");
        }
    }

    #[test]
    fn tira_as_opcoes_da_lista() {
        let mut args: Vec<String> = ["ip", "--manter", "1=255", "--sem-apagar", "10"]
            .map(String::from)
            .to_vec();
        assert_eq!(take_option(&mut args, "--manter"), Ok(Some("1=255".into())));
        assert!(take_flag(&mut args, "--sem-apagar"));
        assert!(!take_flag(&mut args, "--sem-apagar"));
        assert_eq!(args, ["ip", "10"]);
        assert!(take_option(&mut vec!["--manter".into()], "--manter").is_err());
    }
}
