import React from 'react';

export const LGU_SEAL_ASSET_URL = '/report-assets/san-jose-seal.png';
export const LGU_FOOTER_ASSET_URL = '/report-assets/san-jose-footer.jpg';

/**
 * Official Municipality of San Jose — Office of the Municipal Planning and Development Coordinator
 * letterhead matching `docs/report/Report Template.docx` (`word/header1.xml`).
 */
export const LguReportHeader: React.FC = () => {
  return (
    <header
      className="cbms-lgu-header"
      style={{
        paddingBottom: '6px',
        marginBottom: '8px',
        backgroundColor: '#ffffff',
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '12px',
          paddingBottom: '6px',
        }}
      >
        <img
          src={LGU_SEAL_ASSET_URL}
          alt="Municipality of San Jose Official Seal"
          style={{
            width: '66px',
            height: '66px',
            objectFit: 'contain',
            flexShrink: 0,
          }}
        />
        <div style={{ lineHeight: 1.2, flex: 1 }}>
          <div
            style={{
              fontFamily:
                '"Old English Text MT", "UnifrakturMaguntia", "Times New Roman", Georgia, serif',
              fontSize: '10.5pt',
              color: '#000000',
              fontWeight: 400,
            }}
          >
            Republic of the Philippines
          </div>
          <div
            style={{
              fontFamily: '"Calibri", "Segoe UI", Arial, sans-serif',
              fontSize: '9.5pt',
              color: '#000000',
            }}
          >
            Province of Dinagat Islands
          </div>
          <div
            style={{
              fontFamily: '"Calibri", "Segoe UI", Arial, sans-serif',
              fontSize: '9.5pt',
              color: '#000000',
              fontWeight: 700,
            }}
          >
            Municipality of San Jose
          </div>
          <div
            style={{
              fontFamily: '"Arial Black", "Arial", "Segoe UI", sans-serif',
              fontSize: '13.5pt',
              lineHeight: 1.12,
              fontWeight: 900,
              color: '#FF0000',
              letterSpacing: '0.01em',
              marginTop: '2px',
              marginBottom: '2px',
            }}
          >
            OFFICE OF THE MUNICIPAL PLANNING AND DEVELOPMENT COORDINATOR
          </div>
          <div
            style={{
              fontFamily: '"Calibri", "Segoe UI", Arial, sans-serif',
              fontSize: '8.5pt',
              color: '#000000',
            }}
          >
            P-4 Brgy. Sta Cruz, San Jose, Province of Dinagat Islands
          </div>
        </div>
      </div>

      {/* Crimson Accent Rule matching word/header1.xml (#C00000) */}
      <div
        aria-hidden="true"
        style={{
          height: '4px',
          width: '100%',
          backgroundColor: '#C00000',
        }}
      />
    </header>
  );
};

/**
 * Official Municipality of San Jose "LIG-ON NGA SAN JOSE" contact footer banner
 * matching `docs/report/Report Template.docx` (`word/footer1.xml`).
 */
export const LguReportFooter: React.FC = () => {
  return (
    <footer
      className="cbms-lgu-footer"
      style={{
        paddingTop: '8px',
        backgroundColor: '#ffffff',
      }}
    >
      <img
        src={LGU_FOOTER_ASSET_URL}
        alt="Lig-on Nga San Jose — Contact: 0927 327 9127 / 0950 855 0705 · ootmsanjose@gmail.com · Lig-on Nga San Jose - Dinagat Islands"
        style={{
          display: 'block',
          width: '100%',
          height: 'auto',
          maxHeight: '72px',
          objectFit: 'contain',
          objectPosition: 'center bottom',
        }}
      />
    </footer>
  );
};
