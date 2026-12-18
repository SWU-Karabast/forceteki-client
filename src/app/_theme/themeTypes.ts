import '@mui/material/styles';
import type { SimplePaletteColorOptions } from '@mui/material/styles';
import '@mui/material/Typography';
import '@mui/material/Paper';

declare module '@mui/material/styles' {
    // a custom color is not filled out with light, dark and contrastText as the standard ones are, so only `main` is set
    interface Palette {
        keyword: SimplePaletteColorOptions;
    }
    interface PaletteOptions {
        keyword?: SimplePaletteColorOptions;
    }
    interface TypographyVariants {
        bodyBold: React.CSSProperties; // Define your custom variant here
    }
    interface TypographyVariantsOptions {
        bodyBold?: React.CSSProperties;
    }
    interface BreakpointOverrides {
        xs: true,
        sm: true,
        iphoneSE: true,
        iphone12: true,
        md: true,
        iphone14max: true,
        ipadMini: true,
        ipadAir: true,
        lg: true,
        ipadPro: true,
        desktopHD: true,
        xl: true,
        xxl: true,
        xxxl: true         
    }
}

declare module '@mui/material/Typography' {
    interface TypographyPropsVariantOverrides {
        bodyBold: true;
    }
}

declare module '@mui/material/Paper' {
    interface PaperPropsVariantOverrides {
        blue: true;
        black: true;  
    }
}