import zipfile
import xml.etree.ElementTree as ET
import json

def parse_xlsx(filepath):
    with open(filepath, 'rb') as f:
        z = zipfile.ZipFile(f)
        
        # Read shared strings
        shared_strings = []
        if 'xl/sharedStrings.xml' in z.namelist():
            ss_xml = ET.fromstring(z.read('xl/sharedStrings.xml'))
            ns = {'s': 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'}
            for si in ss_xml.findall('.//s:si', ns):
                # concatenate all t elements
                texts = [t.text for t in si.findall('.//s:t', ns) if t.text]
                shared_strings.append(''.join(texts))
        
        # Read workbook to get sheet mapping
        wb_xml = ET.fromstring(z.read('xl/workbook.xml'))
        ns = {'s': 'http://schemas.openxmlformats.org/spreadsheetml/2006/main',
              'r': 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'}
        sheets_info = []
        for s in wb_xml.findall('.//s:sheet', ns):
            name = s.attrib['name']
            r_id = s.attrib['{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id']
            sheets_info.append((name, r_id))
            
        # Read rels to get filename for each r_id
        rels_xml = ET.fromstring(z.read('xl/_rels/workbook.xml.rels'))
        ns_rels = {'r': 'http://schemas.openxmlformats.org/package/2006/relationships'}
        rel_map = {}
        for r in rels_xml.findall('.//r:Relationship', ns_rels):
            rel_map[r.attrib['Id']] = r.attrib['Target']
            
        workbook_data = {}
        
        for name, r_id in sheets_info:
            target_path = 'xl/' + rel_map[r_id]
            if target_path not in z.namelist():
                continue
            sheet_xml = ET.fromstring(z.read(target_path))
            ns_s = {'s': 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'}
            
            rows_data = []
            for row in sheet_xml.findall('.//s:row', ns_s):
                row_idx = int(row.attrib.get('r', len(rows_data) + 1))
                cell_dict = {}
                for c in row.findall('.//s:c', ns_s):
                    cell_ref = c.attrib.get('r', '')
                    cell_type = c.attrib.get('t', '')
                    v_elem = c.find('.//s:v', ns_s)
                    val = v_elem.text if v_elem is not None else None
                    
                    if cell_type == 's' and val is not None:
                        val = shared_strings[int(val)] if int(val) < len(shared_strings) else val
                    elif cell_type == 'inlineStr':
                        is_elem = c.find('.//s:is/s:t', ns_s)
                        if is_elem is not None:
                            val = is_elem.text
                    
                    cell_dict[cell_ref] = val
                rows_data.append((row_idx, cell_dict))
                
            workbook_data[name] = rows_data
            
        return workbook_data

if __name__ == '__main__':
    wb = parse_xlsx('New IT Inventory.xlsx')
    for sheet_name, rows in wb.items():
        print(f"\n==========================================")
        print(f"SHEET: {sheet_name} ({len(rows)} rows)")
        print(f"==========================================")
        for row_idx, cells in rows[:15]:
            if cells:
                print(f"Row {row_idx}: {cells}")
